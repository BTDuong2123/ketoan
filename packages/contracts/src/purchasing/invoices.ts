/**
 * HOÁ ĐƠN ĐẦU VÀO CỦA NHÀ CUNG CẤP — phần tính dùng chung (máy chủ + giao diện):
 *   - Khuôn hoá đơn NCC (đầu phiếu + dòng hàng theo cách NCC ghi: mã / tên / ĐVT của họ) — nguồn: gõ tay, Excel, AI đọc ảnh / PDF, API.
 *   - Nhận diện mã: dòng hoá đơn (mã / tên / ĐVT bên NCC) → mã hàng bên mình. Thứ tự tin cậy:
 *       1. bảng nhận diện đã học (người dùng đã chọn mã cho đúng cách ghi này của NCC) — theo mã NCC, rồi theo tên;
 *       2. khai báo mặt hàng của NCC (Mặt hàng & giá mua: mã / tên hàng bên NCC);
 *       3. NCC ghi đúng mã của mình.
 *     Không khớp chắc chắn thì CHỈ GỢI Ý (điểm giống tên, cùng quy cách 400g / 800g…) — người dùng chọn, phần mềm học lại.
 *   - Đối soát hoá đơn ↔ phiếu nhập theo từng mã, quy về ĐVT nhỏ nhất, so giá CHƯA thuế sau chiết khấu, thuế suất, tổng tiền.
 */
import { type SupplierInvoice, type InvoiceLine, r2 } from './invoice-types.js';

export { taxCodeOfRate, type InvoiceSource, type InvoiceStatus, type MatchSource, type InvoiceLine, type SupplierInvoice, type ItemAlias, type MatchCandidate } from './invoice-types.js';
export { normText, nameKey, unitKey, nameScore, unitFor, matchLine, type MatchSources } from './item-matching.js';
export { RECONCILE_LABEL, reconcileInvoice, linesFromInvoice, type ReconcileState, type ReceiptLineLite, type ReconcileRow, type ReconcileResult } from './invoice-reconcile.js';

/** Khuôn JSON dịch vụ đọc hoá đơn (AI, cổng ngoài) trả về — một tệp có thể có nhiều hoá đơn. */
export interface ParsedInvoice {
  form?: string; series?: string; no: string; date?: string;
  sellerTaxCode?: string; sellerName?: string; buyerTaxCode?: string;
  /** Đơn giá trên hoá đơn đã gồm thuế (một số mẫu ghi giá thanh toán) — mặc định chưa thuế. */
  priceIncludesVat?: boolean;
  totalBeforeTax?: number; totalDiscount?: number; totalTax?: number; total?: number;
  lines: { supplierSku?: string; supplierName: string; supplierUnit?: string; qty: number; price?: number; discountAmount?: number; amount?: number; taxRate?: number | null; taxAmount?: number; isGift?: boolean }[];
  data?: Record<string, unknown>;
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v) || 0);

/** Chuẩn hoá hoá đơn đọc được (Excel / AI): đơn giá về CHƯA thuế, thành tiền, tiền thuế, cờ hàng tặng, tổng cộng nếu thiếu. */
export function normalizeParsed(p: ParsedInvoice): Omit<SupplierInvoice, 'partnerCode' | 'source' | 'status' | 'note'> {
  const lines: InvoiceLine[] = p.lines.filter((l) => (l.supplierName || l.supplierSku) && num(l.qty) !== 0).map((l, i) => {
    // Trống / null = không chịu thuế (KCT).
    const rate = l.taxRate === null || l.taxRate === undefined || (l.taxRate as unknown) === '' ? null : num(l.taxRate);
    const qty = num(l.qty);
    let price = num(l.price);
    if (p.priceIncludesVat && rate) price = price / (1 + rate / 100);
    const disc = num(l.discountAmount);
    const amount = l.amount !== undefined && !p.priceIncludesVat ? num(l.amount) : r2(qty * price - disc);
    if (!price && amount && qty) price = (amount + disc) / qty;
    const isGift = Boolean(l.isGift) || (!price && !amount);
    return {
      lineNo: i + 1, supplierSku: String(l.supplierSku ?? '').trim(), supplierName: String(l.supplierName ?? '').trim(), supplierUnit: String(l.supplierUnit ?? '').trim(), qty,
      price: Math.round(price * 10000) / 10000, discountAmount: disc, amount: isGift ? 0 : amount, taxRate: rate,
      taxAmount: l.taxAmount !== undefined ? num(l.taxAmount) : rate ? Math.round((amount * rate) / 100) : 0, isGift, sku: null, unit: null, matchSource: 'none',
    };
  });
  const before = lines.reduce((s, l) => s + l.amount, 0), tax = lines.reduce((s, l) => s + l.taxAmount, 0);
  return {
    form: String(p.form ?? '').trim(), series: String(p.series ?? '').trim(), no: String(p.no ?? '').trim(), date: p.date ?? '',
    sellerTaxCode: String(p.sellerTaxCode ?? '').trim(), sellerName: String(p.sellerName ?? '').trim(), buyerTaxCode: String(p.buyerTaxCode ?? '').trim(),
    totalBeforeTax: p.totalBeforeTax !== undefined ? num(p.totalBeforeTax) : r2(before), totalDiscount: num(p.totalDiscount),
    totalTax: p.totalTax !== undefined ? num(p.totalTax) : r2(tax), total: p.total !== undefined ? num(p.total) : r2(before + tax),
    data: p.data ?? {}, lines,
  };
}

/** Số hoá đơn hiển thị: ký hiệu + số. */
export const invoiceLabel = (x: Pick<SupplierInvoice, 'series' | 'no'>) => (x.series ? `${x.series}-${x.no}` : x.no);

/** Cùng một hoá đơn: số giống nhau (bỏ số 0 đầu), ký hiệu giống nhau khi cả hai có ký hiệu. */
export const sameInvoice = (a: { no: string; series?: string }, b: { no: string; series?: string }) => {
  const n = (x: string) => x.trim().replace(/^0+/, '').toLowerCase();
  if (!a.no || !b.no || n(a.no) !== n(b.no)) return false;
  return !a.series || !b.series || a.series.trim().toLowerCase() === b.series.trim().toLowerCase();
};
