/** Chọn chính sách, chiết khấu, tính tiền phiếu mua. */
import { ratioOf, type ProductUnit } from './purchase-prices.js';
import type { Policy, PolicyKind, PDoc, PLine } from './types.js';
import { giftItemsOf, tradeDiscountReady, tradeTimes, giftMatches, policiesFor } from './gifts.js';
import { num, TAX_RATE } from './arithmetic.js';
import { termFromRule, termText, dueDateFor } from './payment-terms.js';

/* ------------------------------------------------------------------ chính sách */

export function policyApplies(p: Policy, ctx: { date: string; partnerCode?: string; brandCode?: string; sku?: string; branchCode?: string }) {
  if (!p.isActive) return false;
  if (p.validFrom && ctx.date < p.validFrom) return false;
  if (p.validTo && ctx.date > p.validTo) return false;
  const s = p.scope;
  return (!s.partnerCode || s.partnerCode === ctx.partnerCode) && (!s.brandCode || s.brandCode === ctx.brandCode)
    && (!s.sku || s.sku === ctx.sku) && (!s.branchCode || s.branchCode === ctx.branchCode);
}

/** Chính sách khớp nhất (phạm vi hẹp hơn, ưu tiên cao hơn đứng trước). */
export function findPolicy(policies: Policy[], kind: PolicyKind, ctx: Parameters<typeof policyApplies>[1]): Policy | undefined {
  const spec = (p: Policy) => Object.values(p.scope).filter(Boolean).length;
  return policies.filter((p) => p.kind === kind && policyApplies(p, ctx)).sort((a, b) => spec(b) - spec(a) || (b.priority ?? 0) - (a.priority ?? 0))[0];
}

/**
 * Bảng chiết khấu theo mã hàng (item_discount): một chính sách chứa nhiều mã — mỗi dòng { sku, pct | amount, unit?, minQty? }.
 * Dòng phiếu khớp mã (và ĐVT nếu dòng bảng có ghi ĐVT, SL ≥ minQty) thì lấy CK của dòng đó; nhiều chính sách cùng áp thì chính
 * sách phạm vi hẹp hơn / ưu tiên cao hơn thắng; trong một chính sách, dòng có minQty lớn nhất mà SL đạt thắng.
 */
export interface ItemDiscount { sku: string; pct?: number; amount?: number; unit?: string; minQty?: number; note?: string }

export function itemDiscountFor(policies: Policy[], ctx: Parameters<typeof policyApplies>[1] & { sku: string; unit?: string; qty: number }): { policy: Policy; item: ItemDiscount } | undefined {
  const spec = (p: Policy) => Object.values(p.scope).filter(Boolean).length;
  const cands = policies.filter((p) => p.kind === 'item_discount' && policyApplies(p, { ...ctx, sku: undefined })).sort((a, b) => spec(b) - spec(a) || (b.priority ?? 0) - (a.priority ?? 0));
  const same = (a?: string, b?: string) => (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();
  for (const p of cands) {
    const items = ((p.rule.items as ItemDiscount[] | undefined) ?? []).filter((i) => i.sku === ctx.sku && (!i.unit || same(i.unit, ctx.unit)) && ctx.qty >= (i.minQty ?? 0));
    const item = items.sort((a, b) => (b.minQty ?? 0) - (a.minQty ?? 0))[0];
    if (item && (item.pct || item.amount)) return { policy: p, item };
  }
  return undefined;
}

/** Bậc khớp: dòng có `from` lớn nhất ≤ giá trị (không áp nhầm bậc cao hơn). */
export function pickTier<T extends { from: number }>(tiers: T[], value: number): T | undefined {
  return [...tiers].sort((a, b) => b.from - a.from).find((t) => value >= t.from);
}

/* ------------------------------------------------------------------ áp riêng / áp đồng thời */

/**
 * Cách áp của chương trình chiết khấu / khuyến mại (rule.apply, khai ở form chính sách):
 *   - 'together' (mặc định, trống): áp ĐỒNG THỜI — cộng với các chương trình khác;
 *   - 'exclusive': ÁP RIÊNG — mã hàng đã nhận chương trình này thì không nhận chương trình chiết khấu / khuyến mại nào khác.
 * Chỉ các loại tính lúc lập phiếu (CK theo mã, bậc SL, CK trên đơn, mua X tặng Y); CKTT và thưởng cuối kỳ không xét.
 */
export type ApplyMode = 'together' | 'exclusive';

export const STACK_KINDS: PolicyKind[] = ['item_discount', 'qty_tier', 'trade_discount', 'promo_gift'];
export const isExclusive = (p: Pick<Policy, 'rule'>) => p.rule.apply === 'exclusive';
export interface ExclusiveHit { winner: Policy; blocked: Policy[]; /** Chương trình thắng là mua X tặng Y: chỉ dòng này của nó được áp cho mã. */ winnerRow?: number }

/**
 * Theo từng mã hàng mua của phiếu: các chương trình khớp mã đó; có chương trình áp riêng thì chọn MỘT (ưu tiên cao hơn,
 * bằng nhau thì lợi hơn — số tiền giảm / giá trị quà lớn hơn), mọi chương trình khác bị chặn cho mã đó (mã khác không ảnh hưởng).
 * policies đã bỏ các chương trình bỏ tích trên phiếu (bỏ tích chương trình áp riêng → các chương trình khác áp lại).
 */
export function exclusiveBySku(doc: PDoc, policies: Policy[]): Map<string, ExclusiveHit> {
  const out = new Map<string, ExclusiveHit>();
  if ((doc.kind !== 'receipt' && doc.kind !== 'order') || !policies.some((p) => STACK_KINDS.includes(p.kind) && (isExclusive(p) || (p.kind === 'promo_gift' && giftItemsOf(p).some((i) => i.apply === 'exclusive'))))) return out;
  const buy = doc.lines.filter((l) => l.lineType === 'buy' && l.sku);
  const netAll = buy.reduce((t, l) => t + l.qty * l.price, 0);
  const bySku = new Map<string, PLine[]>();
  for (const l of buy) bySku.set(l.sku, [...(bySku.get(l.sku) ?? []), l]);
  for (const [sku, ls] of bySku) {
    const first = ls[0]!;
    const qty = ls.reduce((t, l) => t + l.qty, 0), gross = ls.reduce((t, l) => t + l.qty * l.price, 0), unitPrice = qty ? gross / qty : 0;
    const ctx = { date: doc.docDate, partnerCode: doc.partnerCode, brandCode: first.brandCode ?? doc.brandCode, branchCode: doc.branchCode, sku };
    const cands: { p: Policy; value: number; row?: number; exclusive?: boolean }[] = [];
    for (const p of policies) {
      if (!STACK_KINDS.includes(p.kind)) continue;
      if (p.kind === 'item_discount') {
        if (!policyApplies(p, { ...ctx, sku: undefined })) continue;
        const item = ((p.rule.items as ItemDiscount[] | undefined) ?? []).filter((i) => i.sku === sku && (!i.unit || i.unit.toLowerCase() === first.unit.toLowerCase()) && qty >= (i.minQty ?? 0)).sort((a, b) => (b.minQty ?? 0) - (a.minQty ?? 0))[0];
        if (item && (item.pct || item.amount)) cands.push({ p, value: item.pct ? (gross * item.pct) / 100 : (item.amount ?? 0) * qty });
      } else if (p.kind === 'qty_tier') {
        if (!policyApplies(p, ctx)) continue;
        const t = pickTier((p.rule.tiers as { from: number; pct: number }[]) ?? [], qty);
        if (t?.pct) cands.push({ p, value: (gross * t.pct) / 100 });
      } else if (p.kind === 'trade_discount') {
        if (p.scope.sku) { if (policyApplies(p, ctx)) cands.push({ p, value: num(p.rule.pct) ? (gross * num(p.rule.pct)) / 100 : num(p.rule.amount) }); }
        else if (doc.orderDiscount === undefined && policyApplies(p, { ...ctx, sku: undefined, brandCode: doc.brandCode }) && tradeDiscountReady(p, netAll)) {
          cands.push({ p, value: num(p.rule.pct) ? (gross * num(p.rule.pct)) / 100 : netAll ? (num(p.rule.amount) * tradeTimes(p, netAll) * gross) / netAll : 0 });
        }
      } else if (p.kind === 'promo_gift') {
        if (!policyApplies(p, { ...ctx, sku })) continue;
        for (const m of giftMatches(p, sku, ls)) if (m.expected) cands.push({ p, value: m.value, row: m.index, exclusive: m.exclusive });
      }
    }
    const ex = cands.filter((c) => c.exclusive ?? isExclusive(c.p)).sort((a, b) => (b.p.priority ?? 0) - (a.p.priority ?? 0) || b.value - a.value || a.p.code.localeCompare(b.p.code));
    if (ex.length) {
      const w = ex[0]!;
      // Dòng quà áp riêng thắng: các dòng khác của CÙNG chính sách cho mã này cũng không áp (winnerRow), chính sách khác bị chặn.
      out.set(sku, { winner: w.p, ...(w.row !== undefined ? { winnerRow: w.row } : {}), blocked: [...new Set(cands.filter((c) => c.p !== w.p).map((c) => c.p))] });
    }
  }
  return out;
}

/** Chính sách dùng được cho một mã hàng sau khi xét áp riêng. */
export const policiesForSku = (ex: Map<string, ExclusiveHit>, policies: Policy[], sku: string) => {
  const hit = ex.get(sku);
  return hit ? policies.filter((p) => !hit.blocked.includes(p)) : policies;
};

/* ------------------------------------------------------------------ tính phiếu */

export interface LineCalc extends PLine {
  gross: number;         // SL × đơn giá
  lineDiscount: number;  // CK dòng
  orderDiscount: number; // phần CK đơn phân bổ vào dòng
  after: number;         // sau CK (cùng loại giá với đơn giá)
  beforeTax: number;
  tax: number;
  /** Giá vốn thực tế / ĐVT (trước thuế, sau CK, đã chia quà người bán). */
  realUnitCost: number;
}

export interface TraceItem { policy: string; kind: PolicyKind | 'manual'; text: string; amount?: number }

export interface DocCalc {
  lines: LineCalc[];
  gross: number; lineDiscount: number; orderDiscount: number; beforeTax: number; tax: number; payable: number;
  buyQty: number; giftSellerQty: number; giftConsumerQty: number;
  dueDate?: string; paymentDiscountExpected?: number;
  /** Phiếu đổi hàng: giá trị trả đi / nhận về (gồm thuế), chênh lệch = nhận − trả (dương: công ty trả thêm NCC). */
  exchange?: { outBeforeTax: number; outTax: number; inBeforeTax: number; inTax: number; diff: number };
  trace: TraceItem[];
}

/** Phân bổ `total` theo trọng số, làm tròn đồng, phần dư dồn vào dòng lớn nhất → tổng khớp tuyệt đối. */
export function allocate(total: number, weights: number[]): number[] {
  const sum = weights.reduce((s, w) => s + w, 0);
  if (!sum || !total) return weights.map(() => 0);
  const raw = weights.map((w) => (total * w) / sum);
  const out = raw.map(Math.floor);
  let rest = Math.round(total - out.reduce((s, v) => s + v, 0));
  const order = raw.map((r, i) => ({ i, frac: r - Math.floor(r) })).sort((a, b) => b.frac - a.frac);
  for (let k = 0; rest > 0 && k < order.length; k++, rest--) out[order[k]!.i]! += 1;
  return out;
}

/**
 * opts.units: ĐVT của các mã (tỉ lệ quy đổi) — giá vốn thực tế / ĐVT tính trên ĐVT NHỎ NHẤT rồi đổi lại theo ĐVT của dòng, nên
 * dòng mua theo Thùng + quà theo Lon cùng mã vẫn đúng. Không truyền thì coi mọi ĐVT tỉ lệ 1 (đúng khi các dòng cùng ĐVT).
 */
export function computeDoc(doc: PDoc, policies: Policy[], opts: { holidays?: string[]; units?: Record<string, ProductUnit[]> } = {}): DocCalc {
  policies = policiesFor(doc, policies);
  const trace: TraceItem[] = [];
  const ctxBase = { date: doc.docDate, partnerCode: doc.partnerCode, brandCode: doc.brandCode, branchCode: doc.branchCode };
  // Chương trình áp riêng: mã hàng nhận nó thì các chương trình khác bị chặn cho mã đó.
  const ex = exclusiveBySku(doc, policies);
  const all = policies;
  // 1. CK dòng: % nhập tay → bảng chiết khấu theo mã hàng (item_discount) → bậc số lượng theo mã.
  const lines = doc.lines.map((l) => {
    const policies = policiesForSku(ex, all, l.sku);
    const gross = l.lineType === 'buy' ? Math.round(l.qty * l.price) : 0;
    let pct = l.discountPct;
    let amt = l.discountAmt;
    if (pct === undefined && amt === undefined && l.lineType === 'buy') {
      const hit = itemDiscountFor(policies, { ...ctxBase, brandCode: l.brandCode ?? doc.brandCode, sku: l.sku, unit: l.unit, qty: l.qty });
      if (hit) {
        if (hit.item.pct) pct = hit.item.pct; else amt = Math.round((hit.item.amount ?? 0) * l.qty);
        trace.push({ policy: hit.policy.code, kind: 'item_discount', text: `${l.sku}: ${hit.item.pct ? `CK ${hit.item.pct}%` : `giảm ${(hit.item.amount ?? 0).toLocaleString('vi-VN')}đ / ${hit.item.unit || l.unit}`}${hit.item.minQty ? ` (mua từ ${hit.item.minQty})` : ''} — ${hit.policy.name}` });
      }
    }
    if (pct === undefined && amt === undefined && l.lineType === 'buy') {
      const tier = findPolicy(policies, 'qty_tier', { ...ctxBase, brandCode: l.brandCode ?? doc.brandCode, sku: l.sku });
      const t = tier ? pickTier((tier.rule.tiers as { from: number; pct: number }[]) ?? [], l.qty) : undefined;
      if (tier && t && t.pct) { pct = t.pct; trace.push({ policy: tier.code, kind: 'qty_tier', text: `${l.sku}: SL ${l.qty} → bậc từ ${t.from}, CK ${t.pct}%` }); }
    }
    // CK trên đơn khai cho RIÊNG một mã (phạm vi có mã hàng): áp vào dòng mã đó như CK dòng (sau CK tay, bảng CK theo mã, bậc SL
    // — không cộng trùng). CK trên đơn không ghi mã vẫn áp cả đơn ở bước 2. Ghi vết là item_discount để không lẫn với CK đơn.
    if (pct === undefined && amt === undefined && l.lineType === 'buy' && (doc.kind === 'receipt' || doc.kind === 'order')) {
      const own = policies.filter((p) => p.kind === 'trade_discount' && p.scope.sku === l.sku && policyApplies(p, { ...ctxBase, brandCode: l.brandCode ?? doc.brandCode, sku: l.sku }))
        .sort((a, b) => Object.values(b.scope).filter(Boolean).length - Object.values(a.scope).filter(Boolean).length || (b.priority ?? 0) - (a.priority ?? 0))[0];
      if (own) {
        if (num(own.rule.pct)) pct = num(own.rule.pct); else if (num(own.rule.amount)) amt = num(own.rule.amount);
        if (pct !== undefined || amt !== undefined) trace.push({ policy: own.code, kind: 'item_discount', text: `${l.sku}: ${pct ? `CK ${pct}%` : `giảm ${num(own.rule.amount).toLocaleString('vi-VN')}đ`} trên đơn (riêng mã) — ${own.name}` });
      }
    }
    const lineDiscount = Math.round((gross * (pct ?? 0)) / 100) + Math.round(amt ?? 0);
    return { ...l, discountPct: pct, gross, lineDiscount, orderDiscount: 0, after: gross - lineDiscount, beforeTax: 0, tax: 0, realUnitCost: 0 };
  });
  // 2. CK đơn: % hoặc tiền, phân bổ vào các dòng mua theo giá trị sau CK dòng.
  let buyIdx = lines.map((l, i) => (l.lineType === 'buy' ? i : -1)).filter((i) => i >= 0);
  let net = buyIdx.reduce((s, i) => s + lines[i]!.after, 0);
  // Phiếu không ghi CK đơn (undefined) → lấy chính sách CKTM của NCC; ghi {} = thoả thuận không chiết khấu.
  let od = doc.orderDiscount;
  // Chính sách CKTM, hạn thanh toán, CKTT chỉ áp cho chứng từ phát sinh công nợ mua (đơn đặt, nhập mua).
  const commercial = doc.kind === 'receipt' || doc.kind === 'order';
  let fromPolicy: Policy | undefined;
  if (od === undefined && commercial) {
    // Chính sách CK trên đơn chỉ tự áp khi đơn đủ điều kiện: tổng đơn ≥ "Áp khi tổng đơn từ" (rule.minOrder); CK số tiền cố định
    // không khai mức tối thiểu thì tiền hàng phải lớn hơn số CK (không bao giờ tự áp làm số phải trả âm). Chưa đủ → gợi ý ở bảng KM.
    const p = findPolicy(policies, 'trade_discount', ctxBase);
    if (p && tradeDiscountReady(p, net)) {
      // Mã hàng đang nhận chương trình áp riêng khác: CK trên đơn không chia vào dòng mã đó (tính trên phần còn lại của đơn).
      const ok = buyIdx.filter((i) => !ex.get(lines[i]!.sku)?.blocked.includes(p));
      if (ok.length) {
        buyIdx = ok; net = ok.reduce((s, i) => s + lines[i]!.after, 0);
        // CK số tiền cộng dồn: mỗi đủ một mức "Áp khi tổng đơn từ" giảm một lần.
        const times = num(p.rule.pct) ? 1 : tradeTimes(p, net);
        if (times) { od = { pct: num(p.rule.pct) || undefined, amount: num(p.rule.amount) ? num(p.rule.amount) * times : undefined }; fromPolicy = p; }
      }
    }
  }
  if (!fromPolicy && od && doc.orderDiscountLines) { buyIdx = buyIdx.filter((i) => doc.orderDiscountLines!.includes(lines[i]!.lineKey)); net = buyIdx.reduce((s, i) => s + lines[i]!.after, 0); }
  const orderDisc = od?.pct ? Math.round((net * od.pct) / 100) : Math.round(od?.amount ?? 0);
  if (orderDisc) {
    const parts = allocate(orderDisc, buyIdx.map((i) => lines[i]!.after));
    buyIdx.forEach((i, k) => { lines[i]!.orderDiscount = parts[k]!; lines[i]!.after -= parts[k]!; });
    // Một vết cho một khoản CK: theo chính sách (mã + tên) hoặc ghi trên phiếu.
    const times = fromPolicy && !od?.pct ? tradeTimes(fromPolicy, net) : 1;
    const what = od?.pct ? `CK ${od.pct}% trên đơn × ${net.toLocaleString('vi-VN')}` : times > 1 ? `CK bằng tiền trên tổng đơn × ${times} lần (cộng dồn: mỗi đủ ${num(fromPolicy!.rule.minOrder).toLocaleString('vi-VN')}đ)` : 'CK bằng tiền trên tổng đơn';
    trace.push(fromPolicy ? { policy: fromPolicy.code, kind: 'trade_discount', text: `${fromPolicy.name}: ${what}`, amount: orderDisc } : { policy: 'Trên phiếu', kind: 'trade_discount', text: `${what} (ghi trên phiếu)`, amount: orderDisc });
  }
  // 3. Thuế: giá gồm VAT → tách ngược; giá chưa VAT → tính thuế trên tiền sau CK.
  for (const l of lines) {
    const rate = TAX_RATE[l.taxCode] ?? 0;
    if (doc.priceIncludesVat) { l.beforeTax = Math.round(l.after / (1 + rate / 100)); l.tax = l.after - l.beforeTax; }
    else { l.beforeTax = l.after; l.tax = Math.round((l.after * rate) / 100); }
  }
  // 4. Giá vốn thực tế: quà người bán chia vào giá (SL tăng, giá trị không đổi); quà người tiêu dùng không chia.
  const rt = (sku: string, unit: string) => (opts.units?.[sku]?.length ? ratioOf(opts.units[sku]!, unit) || 1 : 1);
  const bySku = new Map<string, { value: number; qty: number }>();
  for (const l of lines) {
    if (l.lineType === 'gift_consumer') continue;
    const cur = bySku.get(l.sku) ?? { value: 0, qty: 0 };
    cur.value += l.beforeTax; cur.qty += l.qty * rt(l.sku, l.unit);
    bySku.set(l.sku, cur);
  }
  for (const l of lines) {
    const s = bySku.get(l.sku);
    l.realUnitCost = l.lineType === 'gift_consumer' || !s?.qty ? 0 : Math.round((s.value / s.qty) * rt(l.sku, l.unit) * 100) / 100;
  }
  const sum = (f: (l: LineCalc) => number) => lines.reduce((s, l) => s + f(l), 0);
  const sideSum = (d: 'out' | 'in', f: (l: LineCalc) => number) => lines.reduce((s, l) => s + ((l.dir ?? 'in') === d ? f(l) : 0), 0);
  const exchange = doc.kind === 'exchange'
    ? { outBeforeTax: sideSum('out', (l) => l.beforeTax), outTax: sideSum('out', (l) => l.tax), inBeforeTax: sideSum('in', (l) => l.beforeTax), inTax: sideSum('in', (l) => l.tax), diff: 0 }
    : undefined;
  if (exchange) exchange.diff = exchange.inBeforeTax + exchange.inTax - exchange.outBeforeTax - exchange.outTax;
  const payable = exchange ? exchange.diff : sum((l) => l.beforeTax + l.tax);
  // 5. Hạn thanh toán: điều khoản trên phiếu, không có thì chính sách NCC.
  let term = doc.term;
  if (!term && commercial) {
    const p = findPolicy(policies, 'payment_term', ctxBase);
    if (p) { term = termFromRule(p.rule); trace.push({ policy: p.code, kind: 'payment_term', text: termText(term) }); }
  }
  const dueDate = term ? dueDateFor(term, doc, opts.holidays) : undefined;
  // 6. CKTT dự kiến (chỉ hưởng nếu trả đúng hạn).
  const paymentDiscountPct = doc.paymentDiscount?.pct ?? (commercial ? num(findPolicy(policies, 'payment_discount', ctxBase)?.rule.pct) : 0);
  const paymentDiscountExpected = paymentDiscountPct ? Math.round((payable * paymentDiscountPct) / 100) : undefined;
  if (paymentDiscountPct) trace.push({ policy: doc.paymentDiscount ? 'Trên phiếu' : findPolicy(policies, 'payment_discount', ctxBase)?.code ?? '', kind: 'payment_discount', text: `CKTT ${paymentDiscountPct}% nếu trả đúng hạn${dueDate ? ` (đến ${dueDate.split('-').reverse().join('/')})` : ''}`, amount: paymentDiscountExpected });
  return {
    lines, gross: sum((l) => l.gross), lineDiscount: sum((l) => l.lineDiscount), orderDiscount: orderDisc, beforeTax: sum((l) => l.beforeTax), tax: sum((l) => l.tax), payable,
    buyQty: sum((l) => (l.lineType === 'buy' ? l.qty : 0)), giftSellerQty: sum((l) => (l.lineType === 'gift_seller' ? l.qty : 0)), giftConsumerQty: sum((l) => (l.lineType === 'gift_consumer' ? l.qty : 0)),
    dueDate, paymentDiscountExpected, exchange, trace,
  };
}

/** CKTT khi trả tiền: trả đủ & không quá hạn mới được hưởng. */
export function paymentDiscountFor(payable: number, pct: number, dueDate: string | undefined, payDate: string, paid: number) {
  if (!pct || !dueDate) return { eligible: false, amount: 0, reason: 'Không có CKTT' };
  if (payDate > dueDate) return { eligible: false, amount: 0, reason: `Trả ngày ${payDate} quá hạn ${dueDate}: không được hưởng CKTT` };
  const amount = Math.round((payable * pct) / 100);
  if (paid + amount < payable) return { eligible: false, amount: 0, reason: 'Chưa trả đủ số phải trả sau CKTT' };
  return { eligible: true, amount, reason: `Trả đúng hạn (≤ ${dueDate}): được CKTT ${pct}%` };
}
