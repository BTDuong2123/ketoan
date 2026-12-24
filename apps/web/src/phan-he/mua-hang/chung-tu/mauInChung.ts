/** Dùng chung của các mẫu in mua hàng. */
import { TAX_RATE, giftLineValue, type DocCalc, type Entry, type LineCalc, type PDoc } from '@ketoan/contracts/mua-hang';
import { invoiceText, type PrintCtx } from '@/components/print';
import { GIFT_SOURCE, type StoredDoc } from '../du-lieu';
import './mauIn.css';

/** Một phiếu sẵn sàng để in: phiếu + bảng tính của máy chủ + thông tin NCC, kho, phiếu liên quan. */
export interface PhieuIn {
  doc: StoredDoc;
  calc: DocCalc;
  /** Bút toán chi tiền (Có TK tiền mặt / tiền gửi) — góc Nợ / Có của phiếu chi. */
  chiTien: Entry[];
  ncc: { code: string; name: string; address: string; taxCode: string; phone: string; bankAccount: string; bankName: string; contact: string };
  /** Số các phiếu liên quan (phiếu nhập gốc, đơn đặt…). */
  lienQuan: string[];
}

export const nccText = (p: PhieuIn) => (p.ncc.name ? `${p.ncc.name}${p.ncc.code && p.ncc.code !== p.ncc.name ? ` (${p.ncc.code})` : ''}` : '');
export const rate = (code?: string) => (!code ? '' : code === 'KKKN' ? 'KCT' : code in TAX_RATE ? `${TAX_RATE[code]}%` : code);

/** "Chi nhánh — kho mã · tên": phân kho của phiếu (đơn đặt: kho giao); trống = kho mặc định của chi nhánh (như sổ kho tự gán). */
export const khoText = (p: PhieuIn, ctx: PrintCtx) => `${ctx.branchName(p.doc.branchCode)} — kho ${ctx.kho(p.doc.branchCode, p.doc.warehouseCode || p.doc.deliveryWarehouse)}`;

export const SETTLE: Record<NonNullable<PDoc['settle']>, string> = { offset: 'Bù trừ công nợ', pay: 'Thanh toán bổ sung phần chênh lệch', refund: 'Nhà cung cấp hoàn tiền phần chênh lệch' };

/** "ngày … tháng … năm …" để trống ghi tay (biên bản lập lúc giao hàng). */
export const dayLower = () => 'ngày ...... tháng ...... năm ..........';

/* ------------------------------------------------------------------ nhập kho */

/** Giá trị nhập kho từng dòng: nhập mua = tiền trước thuế sau CK (hàng KM giá 0); nhận quà = giá trị hợp lý trên dòng. */
export const giaTri = (p: PhieuIn, l: LineCalc) => (p.doc.kind === 'gift_in' ? giftLineValue(l) : l.beforeTax);

export const theoText = (p: PhieuIn) => {
  const d = p.doc;
  if (d.kind === 'gift_in') return `Hàng tặng / quà không hoá đơn${d.gift ? ` — ${GIFT_SOURCE[d.gift.source] ?? d.gift.source}${d.gift.program ? `, chương trình ${d.gift.program}` : ''}` : ''}`;
  return [d.invoice?.no ? `Hoá đơn số ${invoiceText(d.invoice)} của ${p.ncc.name}` : '', p.lienQuan.length ? `đơn đặt ${p.lienQuan.join(', ')}` : ''].filter(Boolean).join('; ');
};
