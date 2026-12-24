/** Thưởng, quà tặng, phân bổ chi phí, giá vốn thực. */
import { sql } from 'kysely';
import { allocate, baseUnitOf, ratioOf, brandShare, computeDoc, rebateFor, type Policy } from '@ketoan/contracts/purchasing';
import { toNumber, type Db } from '../../db/client.js';
import { Errors } from '../../core/errors.js';
import { type Ctx } from './analysis.js';
import { refReceipts, spreadOverMany } from './posting.js';
import { unitsOf } from './purchase-prices.js';
import { type StoredDoc } from './store.js';
import { periodRange } from './report-common.js';

export function giftLedger(ctx: Ctx, f: { from?: string; to?: string } = {}) {
  type Row = { sku: string; name: string; branchCode: string; source: string; program: string; hasVat: boolean; openQty: number; inQty: number; outQty: number; onHand: number; unitValue: number; docs: string[] };
  const rows: Row[] = [];
  const row = (sku: string, name: string, branchCode: string, source: string, program: string, hasVat: boolean) => {
    let r = rows.find((x) => x.sku === sku && x.branchCode === branchCode && x.program === program && x.source === source && x.hasVat === hasVat);
    if (!r) rows.push((r = { sku, name, branchCode, source, program, hasVat, openQty: 0, inQty: 0, outQty: 0, onHand: 0, unitValue: 0, docs: [] }));
    return r;
  };
  // Đầu kỳ = phát sinh trước "từ ngày"; trong kỳ = từ ngày → đến ngày.
  const docs = ctx.docs.filter((x) => x.status === 'approved' && (!f.to || x.docDate <= f.to)).sort((a, b) => a.docDate.localeCompare(b.docDate));
  for (const d of docs) {
    const before = Boolean(f.from && d.docDate < f.from);
    for (const l of d.lines) {
      if (d.kind === 'gift_out') {
        // Một mã quà có thể nằm ở nhiều dòng (nguồn / có VAT / không VAT): trừ lần lượt nhập trước xuất trước, dòng hết thì
        // sang dòng kế; xuất vượt tổng tồn thì phần dư ghi vào dòng cuối (âm — kiểm tra xuất vượt tồn đã chặn khi duyệt).
        const cands = rows.filter((x) => x.sku === l.sku && x.branchCode === d.branchCode && (!l.program || x.program === l.program));
        if (!cands.length) cands.push(row(l.sku, l.name, d.branchCode, 'promo_consumer', l.program ?? '', false));
        let left = l.qty;
        cands.forEach((r, k) => {
          const take = k === cands.length - 1 ? left : Math.min(left, Math.max(0, r.openQty + r.inQty - r.outQty));
          if (!take) return;
          left -= take;
          if (before) r.openQty -= take; else { r.outQty += take; r.docs.push(d.docNo); }
        });
        continue;
      }
      const isGiftDoc = Boolean(d.gift) || d.kind === 'gift_in';
      if (!isGiftDoc && l.lineType !== 'gift_consumer') continue;
      if (!['receipt', 'gift_in'].includes(d.kind)) continue;
      const r = row(l.sku, l.name, d.branchCode, d.gift?.source ?? (d.kind === 'gift_in' ? 'supplier_extra' : 'promo_consumer'), l.program ?? d.gift?.program ?? '', d.gift?.hasVat ?? false);
      if (before) r.openQty += l.qty; else { r.inQty += l.qty; r.docs.push(d.docNo); }
      if (l.price) r.unitValue = l.price;
    }
  }
  rows.forEach((r) => { r.onHand = r.openQty + r.inQty - r.outQty; });
  // Ngân sách quà theo chương trình: giá trị đã xuất tặng so với ngân sách.
  const budgets = ctx.policies.filter((p) => p.kind === 'gift_budget' && p.isActive).map((p) => {
    const program = String(p.rule.program);
    const used = rows.filter((r) => r.program === program).reduce((s, r) => s + r.outQty * r.unitValue, 0);
    const bought = rows.filter((r) => r.program === program).reduce((s, r) => s + r.inQty * r.unitValue, 0);
    const amount = Number(p.rule.amount);
    return { policy: p.code, name: p.name, program, amount, bought, used, left: amount - used, pct: amount ? Math.round((used / amount) * 1000) / 10 : 0 };
  });
  return { rows, budgets };
}

export async function rebatePreview(trx: Db, tenantId: string, ctx: Ctx, p: Policy, period: string, manualTotal?: number) {
  const [from, to] = periodRange(period);
  const match = (d: StoredDoc) => d.status === 'approved' && d.docDate >= from && d.docDate <= to && (d.kind === 'receipt' || d.kind === 'return')
    && (!p.scope.brandCode || brandShare(d, p.scope.brandCode) > 0) && (!p.scope.partnerCode || d.partnerCode === p.scope.partnerCode);
  // Thưởng theo nhãn: chỉ cộng các dòng thuộc nhãn (nhãn của mặt hàng; phiếu cũ chưa ghi nhãn dòng thì theo nhãn phiếu).
  const inBrand = (l: { brandCode?: string }, d: StoredDoc) => !p.scope.brandCode || (l.brandCode ?? d.brandCode) === p.scope.brandCode;
  const byDay: Record<number, number> = {};
  const skus = new Map<string, { sku: string; name: string; purchased: number; qty: number }>();
  // Theo ngày: giá trị mua từng mã (thưởng giai đoạn chỉ chia cho hàng mua trong giai đoạn được thưởng).
  const skuDay = new Map<string, Map<number, number>>();
  for (const d of ctx.docs.filter(match)) {
    const sign = d.kind === 'return' ? -1 : 1;
    const c = computeDoc(d, []);
    const day = Number(d.docDate.slice(8, 10));
    byDay[day] = (byDay[day] ?? 0) + sign * c.lines.filter((l) => inBrand(l, d)).reduce((s, l) => s + l.beforeTax, 0);
    for (const l of c.lines.filter((x) => x.lineType !== 'gift_consumer' && x.sku && inBrand(x, d))) {
      const r = skus.get(l.sku) ?? { sku: l.sku, name: l.name, purchased: 0, qty: 0 };
      r.purchased += sign * l.beforeTax; r.qty += sign * l.qty; skus.set(l.sku, r);
      const m = skuDay.get(l.sku) ?? new Map<number, number>(); m.set(day, (m.get(day) ?? 0) + sign * l.beforeTax); skuDay.set(l.sku, m);
    }
  }
  const docsTotal = Object.values(byDay).reduce((a, b) => a + b, 0);
  const sales = { total: manualTotal ?? docsTotal, byDay: manualTotal !== undefined ? undefined : byDay };
  const r = rebateFor(p, sales);
  const rows = [...skus.values()].filter((x) => x.purchased > 0);
  const onHand = new Map<string, number>();
  if (rows.length) {
    const inv = await trx.selectFrom('inventory_movements').select(['sku', sql<string>`SUM(qty)`.as('qty')]).where('tenant_id', '=', tenantId).where('sku', 'in', rows.map((x) => x.sku)).where('doc_date', '<=', to).groupBy('sku').execute();
    for (const x of inv) onHand.set(x.sku, toNumber(x.qty));
  }
  const inRange = (sku: string, from: number, to: number) => [...(skuDay.get(sku) ?? new Map<number, number>())].filter(([d]) => d >= from && d <= to).reduce((t, [, v]) => t + v, 0);
  // Thưởng giai đoạn: mỗi giai đoạn có thưởng chia cho hàng mua TRONG giai đoạn đó (giai đoạn không đạt không nhận phần nào).
  const parts = r.stages?.length && sales.byDay
    ? r.stages.reduce((acc, st) => { const w = rows.map((x) => Math.max(0, inRange(x.sku, st.from, st.to))); const p = w.some((x) => x > 0) ? allocate(st.amount, w) : allocate(st.amount, rows.map((x) => x.purchased)); return acc.map((v, i) => v + p[i]!); }, rows.map(() => 0))
    : allocate(r.amount, rows.map((x) => x.purchased));
  const allocation = rows.map((x, i) => {
    const amount = parts[i]!; const held = Math.max(0, Math.min(onHand.get(x.sku) ?? 0, x.qty));
    const stock = x.qty ? Math.round((amount * held) / x.qty) : 0;
    return { ...x, onHand: held, amount, stock, sold: amount - stock };
  });
  const existing = ctx.docs.find((d) => d.kind === 'rebate' && d.status !== 'cancelled' && d.rebate?.policyCode === p.code && d.rebate?.period === period);
  return { policy: p.code, kind: p.kind, period, from, to, docsTotal, base: r.base, rate: r.rate, amount: r.amount, detail: r.detail, byDay, allocation, existing: existing ? { id: existing.id, docNo: existing.docNo } : null };
}

export function costAllocation(ctx: Ctx, costId: string, basis?: 'value' | 'qty') {
  const costs = ctx.docs.filter((d) => d.kind === 'cost' && d.status !== 'cancelled');
  const cost = costs.find((d) => d.id === costId);
  if (!cost) throw Errors.notFound('phiếu chi phí');
  const receipts = refReceipts(cost, ctx.docs);
  const warnings: string[] = [];
  for (const c of costs.filter((x) => !x.refIds?.length)) warnings.push(`Chi phí ${c.docNo} (${(c.amount ?? 0).toLocaleString('vi-VN')}) chưa gắn phiếu nhập — chưa phân bổ vào giá vốn`);
  const count = new Map<string, number>();
  for (const c of costs) for (const r of c.refIds ?? []) count.set(r, (count.get(r) ?? 0) + 1);
  for (const [r, n] of count) if (n > 1) warnings.push(`Phiếu nhập ${ctx.docs.find((d) => d.id === r)?.docNo ?? r} có ${n} phiếu chi phí — kiểm tra phân bổ trùng`);
  if (!receipts.length) return { cost, receipts: [], rows: [], warnings };
  const b = basis ?? cost.basis ?? 'value';
  const qtyOf = new Map<string, number>();
  for (const r of receipts) for (const l of computeDoc(r, []).lines.filter((x) => x.lineType !== 'gift_consumer')) qtyOf.set(l.sku, (qtyOf.get(l.sku) ?? 0) + l.qty);
  const rows = spreadOverMany(receipts, cost.amount ?? 0, b).rows.map((p) => {
    const q = qtyOf.get(p.sku) ?? 0;
    return { ...p, ratio: 0, unitBefore: q ? p.value / q : 0, unitAfter: q ? (p.value + p.amount) / q : 0 };
  });
  const tot = rows.reduce((s, r) => s + (b === 'qty' ? r.qty : r.value), 0);
  rows.forEach((r) => { r.ratio = tot ? Math.round(((b === 'qty' ? r.qty : r.value) / tot) * 10000) / 100 : 0; });
  return { cost, receipts: receipts.map((r) => ({ id: r.id, docNo: r.docNo, docDate: r.docDate, partnerCode: r.partnerCode })), basis: b, rows, warnings };
}

/** Phần một phiếu chi phí / chiết khấu bổ sung phân bổ vào các mã của MỘT phiếu nhập (phiếu tham chiếu nhiều phiếu nhập thì tách đúng phần). */
function partFor(adj: StoredDoc, receiptId: string, docs: StoredDoc[]): Map<string, number> {
  const m = new Map<string, number>();
  const rs = refReceipts(adj, docs);
  if (!rs.some((r) => r.id === receiptId)) return m;
  for (const p of spreadOverMany(rs, adj.amount ?? 0, adj.basis ?? 'value').parts) if (p.receiptId === receiptId) m.set(p.sku, (m.get(p.sku) ?? 0) + p.amount);
  return m;
}

export async function realCost(trx: Db, tenantId: string, ctx: Ctx, receiptId: string) {
  const r = ctx.docs.find((d) => d.id === receiptId && d.kind === 'receipt');
  if (!r) throw Errors.notFound('phiếu nhập');
  // SL theo ĐVT nhỏ nhất: dòng mua theo Thùng + quà theo Lon cùng mã cộng đúng (giá vốn / ĐVT nhỏ nhất).
  const units = await unitsOf(trx, tenantId, r.lines.map((l) => l.sku));
  const calc = computeDoc(r, [], { units });
  const base = (sku: string, unit: string, q: number) => q * (ratioOf(units[sku] ?? [], unit) || 1);
  const adj = ctx.docs.filter((d) => (d.kind === 'cost' || (d.kind === 'rebate' && !d.rebate)) && d.status === 'approved' && (d.refIds ?? []).includes(r.id));
  const bySku = new Map<string, { sku: string; name: string; unit: string; qty: number; giftQty: number; gross: number; disc: number; before: number; cost: number; rebate: number }>();
  for (const l of calc.lines.filter((x) => x.lineType !== 'gift_consumer' && x.sku)) {
    const x = bySku.get(l.sku) ?? { sku: l.sku, name: l.name, unit: baseUnitOf(units[l.sku] ?? []) || l.unit, qty: 0, giftQty: 0, gross: 0, disc: 0, before: 0, cost: 0, rebate: 0 };
    const vat = r.priceIncludesVat && l.beforeTax ? 1 + l.tax / l.beforeTax : 1;
    if (l.lineType === 'buy') x.qty += base(l.sku, l.unit, l.qty); else x.giftQty += base(l.sku, l.unit, l.qty);
    x.gross += Math.round(l.gross / vat); x.disc += Math.round((l.lineDiscount + l.orderDiscount) / vat); x.before += l.beforeTax;
    bySku.set(l.sku, x);
  }
  for (const a of adj) for (const [sku, amt] of partFor(a, r.id, ctx.docs)) { const x = bySku.get(sku); if (x) { if (a.kind === 'cost') x.cost += amt; else x.rebate += amt; } }
  return { receipt: { id: r.id, docNo: r.docNo, docDate: r.docDate, partnerCode: r.partnerCode }, adjustments: adj.map((a) => ({ docNo: a.docNo, kind: a.kind, amount: a.amount })), rows: [...bySku.values()] };
}

/** TỔNG HỢP THƯỞNG trong tháng: mọi chính sách thưởng đang áp (kỳ tháng / quý / năm chứa tháng đó) — được hưởng bao nhiêu, đã lập / đã hạch toán chưa. */
export async function rebateOverview(trx: Db, tenantId: string, ctx: Ctx, month: string) {
  const out = [];
  for (const p of ctx.policies.filter((x) => ['period_rebate', 'target_rebate', 'stage_rebate'].includes(x.kind) && x.isActive)) {
    const kind = String(p.rule.period ?? 'month');
    const period = kind === 'year' ? month.slice(0, 4) : kind === 'quarter' ? `${month.slice(0, 4)}-Q${Math.floor((Number(month.slice(5, 7)) - 1) / 3) + 1}` : month;
    const r = await rebatePreview(trx, tenantId, ctx, p, period);
    const doc = ctx.docs.find((d) => d.kind === 'rebate' && d.status !== 'cancelled' && d.rebate?.policyCode === p.code && d.rebate?.period === period);
    const target = Number(p.rule.target ?? 0);
    out.push({
      policy: p.code, name: p.name, kind: p.kind, brandCode: p.scope.brandCode, partnerCode: p.scope.partnerCode, period, base: r.base, target: target || null,
      // Cắt (không làm tròn lên) 2 số lẻ — 549.999.999 / 500 triệu hiện 109,99%, khớp với mức thưởng thực tính.
      completion: target ? Math.floor((r.base / target) * 10000) / 100 : null, rate: r.rate, amount: r.amount,
      doc: doc ? { id: doc.id, docNo: doc.docNo, status: doc.status, amount: doc.amount ?? 0, diff: r.amount - (doc.amount ?? 0) } : null,
    });
  }
  return out;
}
