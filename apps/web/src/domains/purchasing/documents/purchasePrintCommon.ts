/** Dùng chung của các mẫu in mua hàng. */
import { TAX_RATE, giftLineValue, type DocCalc, type Entry, type LineCalc, type PDoc } from '@ketoan/contracts/purchasing';
import { invoiceText, type PrintCtx } from '@/components/print';
import { GIFT_SOURCE, type StoredDoc } from '../data';
import './purchasePrint.css';

/** Một phiếu sẵn sàng để in: phiếu + bảng tính của máy chủ + thông tin NCC, kho, phiếu liên quan. */
export interface PurchasePrintDoc {
  doc: StoredDoc;
  calc: DocCalc;
  /** Bút toán chi tiền (Có TK tiền mặt / tiền gửi) — góc Nợ / Có của phiếu chi. */
  payOutEntries: Entry[];
  supplier: { code: string; name: string; address: string; taxCode: string; phone: string; bankAccount: string; bankName: string; contact: string };
  /** Số các phiếu liên quan (phiếu nhập gốc, đơn đặt…). */
  related: string[];
}

export const supplierText = (p: PurchasePrintDoc) => (p.supplier.name ? `${p.supplier.name}${p.supplier.code && p.supplier.code !== p.supplier.name ? ` (${p.supplier.code})` : ''}` : '');
export const rate = (code?: string) => (!code ? '' : code === 'KKKN' ? 'KCT' : code in TAX_RATE ? `${TAX_RATE[code]}%` : code);

/** "Chi nhánh — kho mã · tên": phân kho của phiếu (đơn đặt: kho giao); trống = kho mặc định của chi nhánh (như sổ kho tự gán). */
export const warehouseText = (p: PurchasePrintDoc, ctx: PrintCtx) => `${ctx.branchName(p.doc.branchCode)} — kho ${ctx.warehouse(p.doc.branchCode, p.doc.warehouseCode || p.doc.deliveryWarehouse)}`;

export const SETTLE: Record<NonNullable<PDoc['settle']>, string> = { offset: 'Bù trừ công nợ', pay: 'Thanh toán bổ sung phần chênh lệch', refund: 'Nhà cung cấp hoàn tiền phần chênh lệch' };

/** "ngày … tháng … năm …" để trống ghi tay (biên bản lập lúc giao hàng). */
export const dayLower = () => 'ngày ...... tháng ...... năm ..........';

/* ------------------------------------------------------------------ nhập kho */

/** Giá trị nhập kho từng dòng: nhập mua = tiền trước thuế sau CK (hàng KM giá 0); nhận quà = giá trị hợp lý trên dòng. */
export const lineValue = (p: PurchasePrintDoc, l: LineCalc) => (p.doc.kind === 'gift_in' ? giftLineValue(l) : l.beforeTax);

export const basisText = (p: PurchasePrintDoc) => {
  const d = p.doc;
  if (d.kind === 'gift_in') return `Hàng tặng / quà không hoá đơn${d.gift ? ` — ${GIFT_SOURCE[d.gift.source] ?? d.gift.source}${d.gift.program ? `, chương trình ${d.gift.program}` : ''}` : ''}`;
  return [d.invoice?.no ? `Hoá đơn số ${invoiceText(d.invoice)} của ${p.supplier.name}` : '', p.related.length ? `đơn đặt ${p.related.join(', ')}` : ''].filter(Boolean).join('; ');
};
