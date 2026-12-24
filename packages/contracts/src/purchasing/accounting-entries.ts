/** Thưởng và bút toán của phiếu mua. */
import type { PolicyKind, Policy, PLine, PDoc } from './types.js';
import { pickTier, type DocCalc } from './discounts.js';
import { num, TAX_RATE } from './arithmetic.js';

/* ------------------------------------------------------------------ thưởng cuối kỳ */

export interface RebateResult { policy: string; kind: PolicyKind; base: number; rate: number; amount: number; detail: string[]; /** Thưởng giai đoạn: tiền thưởng và khoảng ngày (luỹ kế: từ đầu tháng) của từng giai đoạn — để chia cho đúng hàng mua trong khoảng đó. */ stages?: { from: number; to: number; amount: number }[] }

/** sales: doanh số mua thuần trước thuế trong kỳ (stage: theo ngày trong tháng). */
export function rebateFor(p: Policy, sales: { total: number; byDay?: Record<number, number> }): RebateResult {
  const detail: string[] = [];
  if (p.kind === 'period_rebate') {
    const t = pickTier((p.rule.tiers as { from: number; pct: number }[]) ?? [], sales.total);
    const rate = t?.pct ?? 0;
    detail.push(`Doanh số ${sales.total.toLocaleString('vi-VN')} → bậc ${t ? `từ ${t.from.toLocaleString('vi-VN')}` : 'chưa đạt'}: ${rate}%`);
    return { policy: p.code, kind: p.kind, base: sales.total, rate, amount: Math.round((sales.total * rate) / 100), detail };
  }
  if (p.kind === 'target_rebate') {
    const target = num(p.rule.target);
    // So ngưỡng bằng số tiền thật (doanh số × 100 ≥ ngưỡng % × chỉ tiêu), không qua % đã làm tròn: thiếu vài đồng là chưa đạt.
    // % hiện ra cắt (không làm tròn lên) 2 số lẻ: 109,999…% hiện 109,99%, không thành 110%.
    const pct = target ? Math.floor((sales.total / target) * 10000) / 100 : 0;
    const t = [...((p.rule.tiers as { fromPct: number; pct: number }[]) ?? [])].sort((a, b) => b.fromPct - a.fromPct).find((x) => target > 0 && sales.total * 100 >= x.fromPct * target);
    const rate = t?.pct ?? 0;
    detail.push(`Hoàn thành ${sales.total.toLocaleString('vi-VN')} / ${target.toLocaleString('vi-VN')} = ${pct}% → ${t ? `ngưỡng ${t.fromPct}%: thưởng ${rate}%` : 'chưa đạt ngưỡng'}`);
    return { policy: p.code, kind: p.kind, base: sales.total, rate, amount: Math.round((sales.total * rate) / 100), detail };
  }
  // stage_rebate: mỗi giai đoạn tính trên doanh số CỦA giai đoạn đó (mode=stage) hoặc luỹ kế từ đầu tháng (mode=cumulative,
  // trừ phần đã thưởng ở giai đoạn trước để không tính trùng).
  const stages = (p.rule.stages as { from: number; to: number; min: number; pct?: number; amount?: number }[]) ?? [];
  const cumulative = p.rule.mode === 'cumulative';
  let total = 0, paidBase = 0, paidTo = 0;
  const parts: { from: number; to: number; amount: number }[] = [];
  for (const s of stages) {
    const inStage = Object.entries(sales.byDay ?? {}).filter(([d]) => Number(d) >= s.from && Number(d) <= s.to).reduce((a, [, v]) => a + v, 0);
    const cum = Object.entries(sales.byDay ?? {}).filter(([d]) => Number(d) <= s.to).reduce((a, [, v]) => a + v, 0);
    const base = cumulative ? cum : inStage;
    const ok = base >= s.min;
    const amt = ok ? (s.amount ?? Math.round(((cumulative ? base - paidBase : base) * (s.pct ?? 0)) / 100)) : 0;
    // Luỹ kế: phần thưởng mới tính trên doanh số tăng thêm từ lần thưởng trước → chia cho hàng mua sau mốc đó.
    if (amt) parts.push({ from: cumulative ? paidTo + 1 : s.from, to: s.to, amount: amt });
    if (ok && cumulative) { paidBase = base; paidTo = s.to; }
    total += amt;
    detail.push(`Giai đoạn ${s.from}–${s.to}: doanh số ${base.toLocaleString('vi-VN')} ${ok ? `≥ ${s.min.toLocaleString('vi-VN')} → ${s.amount ? `${s.amount.toLocaleString('vi-VN')}đ` : `${s.pct}%`} = ${amt.toLocaleString('vi-VN')}` : `< ${s.min.toLocaleString('vi-VN')} → không thưởng`}`);
  }
  return { policy: p.code, kind: p.kind, base: sales.total, rate: 0, amount: total, detail, stages: parts };
}

/* ------------------------------------------------------------------ hạch toán xem trước */

export interface Entry { debit: string; credit: string; amount: number; text: string }

/** Tài khoản mặc định; máy chủ truyền tài khoản thật của đơn vị (cấu hình hạch toán) qua opts.accounts. */
export const ACC = { stock: '1561', vatIn: '1331', payable: '3312', cash: '1111', bank: '1121', giftIncome: '711', giftExpense: '6418', finIncome: '515' };

export type Accounts = typeof ACC;

/** Giá trị quà không hoá đơn: giá trị hợp lý nhập trên dòng, không có thì giá trị khai ở mặt hàng. */
export const giftLineValue = (l: PLine, giftValue?: (sku: string) => number) => Math.round(l.qty * (l.price || giftValue?.(l.sku) || 0));

/**
 * Tài khoản tiền của phiếu: tài khoản chọn trên phiếu nếu đúng loại (tiền mặt 111*, chuyển khoản 112*), không thì mặc định theo cài đặt.
 */
export function moneyAccountOf(doc: Pick<PDoc, 'method' | 'moneyAccount'>, A: Pick<Accounts, 'cash' | 'bank'>): string {
  const cash = doc.method === 'cash';
  const pick = doc.moneyAccount?.trim();
  if (pick && pick.startsWith(cash ? '111' : '112')) return pick;
  return cash ? A.cash : A.bank;
}

export function postingFor(doc: PDoc, calc: DocCalc, opts: { giftValue?: (sku: string) => number; accounts?: Partial<Accounts> } = {}): Entry[] {
  const A = { ...ACC, ...opts.accounts };
  const money = moneyAccountOf(doc, A);
  const e: Entry[] = [];
  if (doc.kind === 'receipt') {
    if (calc.beforeTax) e.push({ debit: A.stock, credit: A.payable, amount: calc.beforeTax, text: 'Giá trị hàng nhập (đã trừ chiết khấu thương mại; hàng KM nhập kho giá 0, chia vào giá vốn)' });
    if (calc.tax) e.push({ debit: A.vatIn, credit: A.payable, amount: calc.tax, text: 'Thuế GTGT đầu vào' });
  } else if (doc.kind === 'gift_in') {
    const v = calc.lines.reduce((s, l) => s + giftLineValue(l, opts.giftValue), 0);
    if (v) e.push({ debit: A.stock, credit: A.giftIncome, amount: v, text: 'Nhận quà / hàng tặng không hoá đơn (giá trị hợp lý)' });
  } else if (doc.kind === 'gift_out') {
    const v = calc.lines.reduce((s, l) => s + giftLineValue(l, opts.giftValue), 0);
    if (v) e.push({ debit: A.giftExpense, credit: A.stock, amount: v, text: 'Xuất quà tặng khách (giá trị tạm tính; giá vốn chốt khi tính giá vốn tháng)' });
  } else if (doc.kind === 'return') {
    if (calc.beforeTax) e.push({ debit: A.payable, credit: A.stock, amount: calc.beforeTax, text: 'Trả hàng nhà cung cấp' });
    if (calc.tax) e.push({ debit: A.payable, credit: A.vatIn, amount: calc.tax, text: 'Giảm thuế GTGT đầu vào' });
  } else if (doc.kind === 'exchange' && calc.exchange) {
    const x = calc.exchange;
    if (x.outBeforeTax) e.push({ debit: A.payable, credit: A.stock, amount: x.outBeforeTax, text: 'Hàng trả đi (xuất kho trả NCC)' });
    if (x.outTax) e.push({ debit: A.payable, credit: A.vatIn, amount: x.outTax, text: 'Giảm thuế đầu vào hàng trả' });
    if (x.inBeforeTax) e.push({ debit: A.stock, credit: A.payable, amount: x.inBeforeTax, text: 'Hàng nhận về (nhập kho)' });
    if (x.inTax) e.push({ debit: A.vatIn, credit: A.payable, amount: x.inTax, text: 'Thuế đầu vào hàng nhận' });
    if (x.diff > 0 && doc.settle === 'pay') e.push({ debit: A.payable, credit: money, amount: x.diff, text: 'Thanh toán bổ sung phần chênh lệch' });
    if (x.diff < 0 && doc.settle === 'refund') e.push({ debit: money, credit: A.payable, amount: -x.diff, text: 'Nhà cung cấp hoàn tiền phần chênh lệch' });
  } else if (doc.kind === 'prepayment') {
    e.push({ debit: A.payable, credit: money, amount: num(doc.amount), text: 'Ứng trước cho nhà cung cấp (tự đối trừ khi nhận hàng, hoá đơn)' });
  } else if (doc.kind === 'payment') {
    if (num(doc.amount)) e.push({ debit: A.payable, credit: money, amount: num(doc.amount), text: 'Trả tiền nhà cung cấp' });
    if (num(doc.paymentDiscountAmount)) e.push({ debit: A.payable, credit: A.finIncome, amount: num(doc.paymentDiscountAmount), text: 'Chiết khấu thanh toán được hưởng (trả đúng hạn)' });
  } else if (doc.kind === 'cost') {
    e.push({ debit: A.stock, credit: A.payable, amount: num(doc.amount), text: 'Chi phí mua hàng phân bổ vào giá vốn từng mã' });
    const rate = TAX_RATE[doc.taxCode ?? ''] ?? 0;
    if (rate) e.push({ debit: A.vatIn, credit: A.payable, amount: Math.round((num(doc.amount) * rate) / 100), text: 'Thuế GTGT đầu vào của dịch vụ' });
  } else if (doc.kind === 'rebate') {
    const rate = TAX_RATE[doc.taxCode ?? ''] ?? 0;
    if (rate) e.push({ debit: A.payable, credit: A.vatIn, amount: Math.round((num(doc.amount) * rate) / 100), text: 'Giảm thuế GTGT đầu vào theo hoá đơn điều chỉnh giảm' });
    e.push({ debit: A.payable, credit: A.stock, amount: num(doc.amount), text: 'Thưởng / chiết khấu cuối kỳ giảm giá trị hàng nhập (giá vốn bình quân tháng tự chia cho hàng còn tồn và hàng đã bán)' });
  }
  return e;
}
