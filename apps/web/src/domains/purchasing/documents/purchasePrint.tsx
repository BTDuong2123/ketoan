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
import { type PDoc } from '@ketoan/contracts/purchasing';
import { BillForm, CashForm, StockForm, UncForm, type PrintTemplate } from '@/components/print';
import { purchaseApi, type StoredDoc, type useNames } from '../data';
import './purchasePrint.css';
import type { PurchasePrintDoc } from './purchasePrintCommon';
import { unc, paymentCashData, AllocationSheet, DiscountSheet } from './purchasePrintMoney';
import { receiptStockData, OrderSheet, HandoverSheet, SupplierReturnSheet, supplierReturnBill, ExchangeSheet, giftIssueData } from './purchasePrintGoods';

export { type PurchasePrintDoc } from './purchasePrintCommon';

/** Nạp đủ một phiếu để in (phiếu đã ghi, bảng tính, bút toán; thông tin ngân hàng NCC khi chi chuyển khoản). */
export async function loadPrintDoc(id: string, h: { names: ReturnType<typeof useNames>; docs: StoredDoc[] }): Promise<PurchasePrintDoc> {
  const { doc, analysis } = await purchaseApi.get(id);
  const unc = (doc.kind === 'payment' || doc.kind === 'prepayment') && doc.method === 'bank';
  const prof = unc && doc.partnerCode ? await purchaseApi.supplier(doc.partnerCode).catch(() => null) : null;
  const p = h.names.partner(doc.partnerCode);
  const tien = [analysis.accounts.cash, analysis.accounts.bank];
  return {
    doc, calc: analysis.calc, payOutEntries: analysis.entries.filter((e) => tien.includes(e.credit)),
    supplier: {
      code: doc.partnerCode, name: p?.name ?? prof?.partner.name ?? h.names.partnerName(doc.partnerCode),
      address: p?.address ?? prof?.partner.address ?? '', taxCode: p?.taxCode ?? prof?.partner.taxCode ?? '', phone: prof?.partner.phone ?? '',
      bankAccount: prof?.partner.bankAccount ?? '', bankName: prof?.partner.bankName ?? '', contact: prof?.partner.contactName ?? '',
    },
    related: (doc.refIds ?? []).map((r) => h.docs.find((d) => d.id === r)?.docNo ?? '').filter(Boolean),
  };
}

/* ------------------------------------------------------------------ danh sách mẫu */

type T = PrintTemplate<PurchasePrintDoc>;

/** Mã mẫu duy nhất trong cả màn MH03 (mẫu mặc định nhớ theo màn, không lẫn giữa các loại phiếu). */
const IMPORT_SPEC: T[] = [
  { id: 'receipt-note', name: 'Phiếu nhập kho 01-VT có giá', paper: 'A4', source: 'rptPhieunhapkho.rpt', render: (p, c) => <StockForm s={receiptStockData(p, c)} ctx={c} /> },
  { id: 'receipt-note-a5', name: 'Phiếu nhập kho A5 ngang', paper: 'A5L', source: 'rptPhieunhapkhoM2.rpt', render: (p, c) => <StockForm s={receiptStockData(p, c, { compact: true })} ctx={c} /> },
  { id: 'receipt-note-qty', name: 'Phiếu nhập kho không giá (cho thủ kho)', paper: 'A4', source: 'rptPhieunhapkhoM3.rpt', render: (p, c) => <StockForm s={receiptStockData(p, c, { noPrice: true })} ctx={c} /> },
];

const PAYMENT_VOUCHER: T = { id: 'payment', name: 'Phiếu chi 02-TT', paper: 'A5L', source: 'Phieuchi.rpt', render: (p, c) => <CashForm c={paymentCashData(p, c)} ctx={c} /> };
const UNC: T = { id: 'payment-order', name: 'Ủy nhiệm chi', paper: 'A4', source: 'rptUNC001.rpt', render: (p, c) => <UncForm u={unc(p, c)} /> };
const ALLOCATION: T = { id: 'cost-allocation', name: 'Bảng phân bổ vào mã hàng', paper: 'A4', render: (p, c) => <AllocationSheet p={p} ctx={c} /> };

export const PURCHASE_PRINT_TEMPLATES: Record<PDoc['kind'], T[]> = {
  order: [
    { id: 'po', name: 'Đơn đặt hàng / Đề nghị nhập hàng', paper: 'A4', source: 'rptPhieuPO.rpt', render: (p, c) => <OrderSheet p={p} ctx={c} /> },
    { id: 'handover-minutes', name: 'Biên bản bàn giao hàng hoá', paper: 'A4', source: 'rptBBBGTBPO.rpt', render: (p, c) => <HandoverSheet p={p} ctx={c} /> },
  ],
  receipt: IMPORT_SPEC,
  gift_in: IMPORT_SPEC,
  return: [
    { id: 'supplier-return', name: 'Phiếu xuất trả hàng nhà cung cấp', paper: 'A4', source: 'rptMuahoantra.rpt', render: (p, c) => <SupplierReturnSheet p={p} ctx={c} /> },
    { id: 'supplier-return-80', name: 'Phiếu xuất trả hàng 80mm', paper: 'roll80', source: 'rptMuahoantra_8cm.rpt', render: (p, c) => <BillForm b={supplierReturnBill(p)} ctx={c} /> },
  ],
  exchange: [{ id: 'exchange', name: 'Phiếu đổi hàng nhà cung cấp', paper: 'A4', render: (p, c) => <ExchangeSheet p={p} ctx={c} /> }],
  gift_out: [{ id: 'gift-issue', name: 'Phiếu xuất kho 02-VT', paper: 'A4', source: 'mẫu chuẩn', render: (p, c) => <StockForm s={giftIssueData(p, c)} ctx={c} /> }],
  prepayment: [PAYMENT_VOUCHER],
  payment: [PAYMENT_VOUCHER],
  cost: [{ id: 'general-payment', name: 'Phiếu chi chung', paper: 'A5L', source: 'Phieuchichung.rpt', render: (p, c) => <CashForm c={paymentCashData(p, c)} ctx={c} /> }, ALLOCATION],
  rebate: [{ id: 'discount-minutes', name: 'Biên bản xác nhận chiết khấu / thưởng', paper: 'A4', render: (p, c) => <DiscountSheet p={p} ctx={c} /> }, ALLOCATION],
};

/** Mẫu in của một phiếu: ứng trước / trả tiền chuyển khoản thì Ủy nhiệm chi đứng đầu (mặc định), sau đó Phiếu chi. */
export function printTemplatesOf(d: Pick<PDoc, 'kind' | 'method'>): T[] {
  if ((d.kind === 'payment' || d.kind === 'prepayment') && d.method === 'bank') return [UNC, PAYMENT_VOUCHER];
  return PURCHASE_PRINT_TEMPLATES[d.kind];
}
