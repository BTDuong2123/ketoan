/** Số liệu đóng băng lúc duyệt phiếu. */
import { termFromRule, type DocCalc, type PDoc, type Policy } from '@ketoan/contracts/purchasing';
import { code } from './store-common.js';
import { pct } from './policies.js';

/**
 * CHIẾT KHẤU TỰ ÁP CHỐT LÚC DUYỆT: CK dòng bộ máy lấy từ chính sách (bậc số lượng, CK theo mã), CK đơn (CKTM NCC), CKTT và
 * điều khoản thanh toán (hạn / công nợ cố định)
 * khi phiếu không ghi tay. Ghi ở data.frozen; phiếu đã duyệt đọc ra thì gắn sẵn vào dòng / đầu phiếu, nên mọi chỗ tính lại
 * không cần chính sách (computeDoc(d, [])) — giá vốn thực tế, tổng hợp mua, phân bổ chi phí, lịch sử giá — ra đúng như bút
 * toán, kể cả khi chính sách sau đó bị sửa / tắt. Bỏ duyệt về nháp thì bỏ qua (phiếu nháp tính lại theo chính sách hiện hành).
 * Chốt cả dòng KHÔNG được CK (0%) để chính sách thêm sau không tự áp ngược vào phiếu cũ.
 * Không chốt ĐƠN ĐẶT: lập phiếu nhập từ đơn chép dòng của đơn (giao một phần phải xét lại bậc theo SL thực nhận).
 */
export const FREEZE_KINDS = ['receipt', 'return', 'exchange'] as const;

export const FREEZE_VERSION = 3;
export interface Frozen { v?: number; lines: ({ discountPct?: number; discountAmt?: number } | null)[]; orderDiscount?: PDoc['orderDiscount']; orderDiscountLines?: string[]; paymentDiscount?: PDoc['paymentDiscount']; term?: PDoc['term'] }

export function freezeOf(doc: PDoc, calc: DocCalc, policies: Policy[]): Frozen {
  const auto = (kind: string) => calc.trace.find((t) => t.kind === kind && t.policy !== 'Trên phiếu')?.policy;
  const rule = (code?: string) => (code ? policies.find((p) => p.code === code)?.rule : undefined);
  const lines = doc.lines.map((l, i) => {
    const c = calc.lines[i];
    if (!c || l.lineType !== 'buy' || l.discountPct !== undefined || l.discountAmt !== undefined) return null;
    const amt = c.lineDiscount - Math.round((c.gross * (c.discountPct ?? 0)) / 100);
    return { discountPct: c.discountPct ?? 0, ...(amt ? { discountAmt: amt } : {}) };
  });
  const f: Frozen = { v: FREEZE_VERSION, lines };
  if (doc.orderDiscount === undefined && (doc.kind === 'receipt' || doc.kind === 'order')) {
    const r = rule(auto('trade_discount'));
    // CK số tiền: chốt đúng số đã giảm (cộng dồn nhiều lần thì là tổng), không phải số tiền một lần của chính sách.
    f.orderDiscount = r ? (Number(r.pct) ? { pct: Number(r.pct) } : { amount: calc.orderDiscount || undefined }) : {};
    // CK trên đơn không chia vào mã đang áp riêng chương trình khác: chốt luôn các dòng được chia.
    const buy = calc.lines.filter((l) => l.lineType === 'buy');
    if (r && buy.some((l) => !l.orderDiscount) && buy.some((l) => l.orderDiscount)) f.orderDiscountLines = buy.filter((l) => l.orderDiscount).map((l) => l.lineKey);
  }
  if (doc.term === undefined && (doc.kind === 'receipt' || doc.kind === 'order')) { const r = rule(auto('payment_term')); if (r) f.term = termFromRule(r); }
  if (doc.paymentDiscount === undefined && (doc.kind === 'receipt' || doc.kind === 'order')) { const pct = Number(rule(auto('payment_discount'))?.pct) || 0; if (pct) f.paymentDiscount = { pct }; }
  return f;
}

export function withFrozen<T extends PDoc>(doc: T, f?: Frozen): T {
  if (!f) return doc;
  return {
    ...doc,
    lines: doc.lines.map((l, i) => (f.lines[i] ? { ...l, ...f.lines[i] } : l)),
    orderDiscount: doc.orderDiscount ?? f.orderDiscount,
    ...(doc.orderDiscount === undefined && f.orderDiscountLines ? { orderDiscountLines: f.orderDiscountLines } : {}),
    paymentDiscount: doc.paymentDiscount ?? f.paymentDiscount,
    term: doc.term ?? f.term,
  };
}
