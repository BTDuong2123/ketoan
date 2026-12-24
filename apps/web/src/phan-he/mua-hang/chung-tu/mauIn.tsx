/**
 * MẪU IN chứng từ mua hàng (MH03) — dựng trên khung in dùng chung (components/print), mẫu theo loại phiếu (mẫu đầu là mặc định).
 *
 * Bố cục dựng theo tên mẫu phần mềm cũ (Crystal .rpt, chưa trích được bố cục chi tiết) và mẫu chuẩn TT200:
 *   Đơn đặt hàng            rptPhieuPO.rpt (A4) · Biên bản bàn giao hàng hoá rptBBBGTBPO.rpt (A4)
 *   Nhập mua / nhận quà     Phiếu nhập kho 01-VT có giá rptPhieunhapkho.rpt (A4), A5 ngang rptPhieunhapkhoM2.rpt, không giá rptPhieunhapkhoM3.rpt
 *   Trả hàng NCC            rptMuahoantra.rpt (A4), rptMuahoantra_8cm.rpt (giấy cuộn 80mm)
 *   Đổi hàng NCC            không có mẫu phần mềm cũ: hàng trả đi / hàng nhận về, chênh lệch
 *   Xuất quà tặng           Phiếu xuất kho 02-VT (TT200)
 *   Ứng trước / trả tiền    Phiếu chi 02-TT Phieuchi.rpt (A5 ngang); chuyển khoản thêm Ủy nhiệm chi rptUNC001.rpt
 *   Chi phí mua hàng        Phiếu chi chung Phieuchichung.rpt; bảng phân bổ chi phí vào mã hàng
 *   Thưởng / CK cuối kỳ     Biên bản xác nhận chiết khấu / thưởng (không có mẫu phần mềm cũ)
 * Số liệu in lấy từ máy chủ (purchaseApi.get: phiếu đã ghi + bảng tính, bút toán) — in đúng bản đã ghi, không phải bản đang sửa.
 */
import { type PDoc } from '@ketoan/contracts/mua-hang';
import { BillForm, CashForm, StockForm, UncForm, type PrintTemplate } from '@/components/print';
import { purchaseApi, type StoredDoc, type useNames } from '../du-lieu';
import './mauIn.css';
import type { PhieuIn } from './mauInChung';
import { unc, phieuChi, PhanBoSheet, ChietKhauSheet } from './mauInTien';
import { nhapKho, DonDatSheet, BanGiaoSheet, TraHangSheet, traHangBill, DoiHangSheet, xuatQua } from './mauInHang';

export { type PhieuIn } from './mauInChung';

/** Nạp đủ một phiếu để in (phiếu đã ghi, bảng tính, bút toán; thông tin ngân hàng NCC khi chi chuyển khoản). */
export async function layPhieuIn(id: string, h: { names: ReturnType<typeof useNames>; docs: StoredDoc[] }): Promise<PhieuIn> {
  const { doc, analysis } = await purchaseApi.get(id);
  const unc = (doc.kind === 'payment' || doc.kind === 'prepayment') && doc.method === 'bank';
  const prof = unc && doc.partnerCode ? await purchaseApi.supplier(doc.partnerCode).catch(() => null) : null;
  const p = h.names.partner(doc.partnerCode);
  const tien = [analysis.accounts.cash, analysis.accounts.bank];
  return {
    doc, calc: analysis.calc, chiTien: analysis.entries.filter((e) => tien.includes(e.credit)),
    ncc: {
      code: doc.partnerCode, name: p?.name ?? prof?.partner.name ?? h.names.partnerName(doc.partnerCode),
      address: p?.address ?? prof?.partner.address ?? '', taxCode: p?.taxCode ?? prof?.partner.taxCode ?? '', phone: prof?.partner.phone ?? '',
      bankAccount: prof?.partner.bankAccount ?? '', bankName: prof?.partner.bankName ?? '', contact: prof?.partner.contactName ?? '',
    },
    lienQuan: (doc.refIds ?? []).map((r) => h.docs.find((d) => d.id === r)?.docNo ?? '').filter(Boolean),
  };
}

/* ------------------------------------------------------------------ danh sách mẫu */

type T = PrintTemplate<PhieuIn>;

/** Mã mẫu duy nhất trong cả màn MH03 (mẫu mặc định nhớ theo màn, không lẫn giữa các loại phiếu). */
const NHAP: T[] = [
  { id: 'pnk', name: 'Phiếu nhập kho 01-VT có giá', paper: 'A4', source: 'rptPhieunhapkho.rpt', render: (p, c) => <StockForm s={nhapKho(p, c)} ctx={c} /> },
  { id: 'pnk-a5', name: 'Phiếu nhập kho A5 ngang', paper: 'A5L', source: 'rptPhieunhapkhoM2.rpt', render: (p, c) => <StockForm s={nhapKho(p, c, { compact: true })} ctx={c} /> },
  { id: 'pnk-sl', name: 'Phiếu nhập kho không giá (cho thủ kho)', paper: 'A4', source: 'rptPhieunhapkhoM3.rpt', render: (p, c) => <StockForm s={nhapKho(p, c, { noPrice: true })} ctx={c} /> },
];

const CHI: T = { id: 'chi', name: 'Phiếu chi 02-TT', paper: 'A5L', source: 'Phieuchi.rpt', render: (p, c) => <CashForm c={phieuChi(p, c)} ctx={c} /> };
const UNC: T = { id: 'unc', name: 'Ủy nhiệm chi', paper: 'A4', source: 'rptUNC001.rpt', render: (p, c) => <UncForm u={unc(p, c)} /> };
const PHAN_BO: T = { id: 'phan-bo', name: 'Bảng phân bổ vào mã hàng', paper: 'A4', render: (p, c) => <PhanBoSheet p={p} ctx={c} /> };

export const MAU_IN: Record<PDoc['kind'], T[]> = {
  order: [
    { id: 'po', name: 'Đơn đặt hàng / Đề nghị nhập hàng', paper: 'A4', source: 'rptPhieuPO.rpt', render: (p, c) => <DonDatSheet p={p} ctx={c} /> },
    { id: 'bbgt', name: 'Biên bản bàn giao hàng hoá', paper: 'A4', source: 'rptBBBGTBPO.rpt', render: (p, c) => <BanGiaoSheet p={p} ctx={c} /> },
  ],
  receipt: NHAP,
  gift_in: NHAP,
  return: [
    { id: 'tra', name: 'Phiếu xuất trả hàng nhà cung cấp', paper: 'A4', source: 'rptMuahoantra.rpt', render: (p, c) => <TraHangSheet p={p} ctx={c} /> },
    { id: 'tra-80', name: 'Phiếu xuất trả hàng 80mm', paper: 'roll80', source: 'rptMuahoantra_8cm.rpt', render: (p, c) => <BillForm b={traHangBill(p)} ctx={c} /> },
  ],
  exchange: [{ id: 'doi', name: 'Phiếu đổi hàng nhà cung cấp', paper: 'A4', render: (p, c) => <DoiHangSheet p={p} ctx={c} /> }],
  gift_out: [{ id: 'pxk-qua', name: 'Phiếu xuất kho 02-VT', paper: 'A4', source: 'mẫu chuẩn', render: (p, c) => <StockForm s={xuatQua(p, c)} ctx={c} /> }],
  prepayment: [CHI],
  payment: [CHI],
  cost: [{ id: 'chi-chung', name: 'Phiếu chi chung', paper: 'A5L', source: 'Phieuchichung.rpt', render: (p, c) => <CashForm c={phieuChi(p, c)} ctx={c} /> }, PHAN_BO],
  rebate: [{ id: 'bb-ck', name: 'Biên bản xác nhận chiết khấu / thưởng', paper: 'A4', render: (p, c) => <ChietKhauSheet p={p} ctx={c} /> }, PHAN_BO],
};

/** Mẫu in của một phiếu: ứng trước / trả tiền chuyển khoản thì Ủy nhiệm chi đứng đầu (mặc định), sau đó Phiếu chi. */
export function mauInCua(d: Pick<PDoc, 'kind' | 'method'>): T[] {
  if ((d.kind === 'payment' || d.kind === 'prepayment') && d.method === 'bank') return [UNC, CHI];
  return MAU_IN[d.kind];
}
