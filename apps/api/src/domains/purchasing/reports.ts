/**
 * Báo cáo phân hệ Mua hàng — đọc SỔ THẬT (công nợ theo chứng từ, biến động kho) + chứng từ mua hàng:
 *   creditOverview   hạn mức NCC / nhãn theo chi nhánh: nợ đã ghi, đang chờ, còn lại; chỉ tiêu cung ứng
 *   dueList          khoản phải trả NCC đang mở (mọi nguồn), từng đợt lịch trả, nhóm tuổi nợ, cảnh báo
 *   lotStock         tồn theo lô / hạn dùng: lô từ phiếu nhập, số tồn thật từ kho, phần đã xuất trừ theo FEFO
 *   giftLedger       nhập - xuất - tồn quà theo nguồn / chương trình / VAT / chi nhánh
 *   rebatePreview    doanh số mua thuần kỳ (nhập − trả), mức thưởng, phân bổ theo mã
 *   costAllocation   phân bổ chi phí mua hàng vào phiếu nhập; realCost giá vốn thực tế từng mã
 */
import { sql } from 'kysely';
import { baseUnitOf, ratioOf, computeDoc, expiryState, orderProgress, orderReconcile, sameInvoice, type LotStock } from '@ketoan/contracts/purchasing';
import { toNumber, type Db } from '../../db/client.js';
import { openOf, type Ctx } from './analysis.js';
import { refReceipts } from './posting.js';
import { unitsForOrders, unitsOf } from './purchase-prices.js';
import { type StoredDoc } from './store.js';
import { today } from './report-common.js';
import { dueList } from './debt-report.js';
import { rebateOverview, giftLedger } from './rebate-report.js';

export { today, periodRange } from './report-common.js';
export { brandBranchUsage, creditOverview, dueList, type DueRow } from './debt-report.js';
export { giftLedger, rebatePreview, costAllocation, realCost, rebateOverview } from './rebate-report.js';

const evs = (ds: StoredDoc[]) => ds.flatMap((d) => d.links.map((l) => l.eventId)).filter(Boolean);

export async function lotStock(trx: Db, tenantId: string, ctx: Ctx, asOf = today()) {
  // Lô nhận vào từ phiếu mua đã duyệt (nhập, nhận về khi đổi), trừ lô trả đi.
  const lots = new Map<string, LotStock>();
  const fromIn = new Set<string>();
  const lotUnits = await unitsOf(trx, tenantId, ctx.docs.filter((x) => x.status === 'approved' && ['receipt', 'return', 'exchange'].includes(x.kind)).flatMap((x) => x.lines.map((l) => l.sku)));
  for (const d of ctx.docs.filter((x) => x.status === 'approved' && ['receipt', 'return', 'exchange'].includes(x.kind))) {
    for (const l of computeDoc(d, [], { units: lotUnits }).lines) {
      if (!l.lotNo || !l.expDate || !l.sku) continue;
      const out = d.kind === 'return' || l.dir === 'out';
      const k = `${d.branchCode}|${l.sku}|${l.lotNo}`;
      const cur = lots.get(k) ?? { sku: l.sku, lotNo: l.lotNo, expDate: l.expDate, mfgDate: l.mfgDate, branchCode: d.branchCode, qty: 0, unitCost: l.realUnitCost, partnerCode: d.partnerCode, docNo: d.docNo, receivedAt: d.docDate };
      // Nguồn của lô = phiếu NHẬN lô vào sớm nhất (phiếu trả đi đọc trước thì không được ghi làm nguồn).
      if (!out && (!fromIn.has(k) || d.docDate < cur.receivedAt)) { Object.assign(cur, { expDate: l.expDate, mfgDate: l.mfgDate, unitCost: l.realUnitCost, partnerCode: d.partnerCode, docNo: d.docNo, receivedAt: d.docDate }); fromIn.add(k); }
      cur.qty += out ? -l.qty : l.qty;
      lots.set(k, cur);
    }
  }
  // Số tồn thật của kho (mọi nguồn: bán, chuyển, kiểm kê…) → phân cho các lô, lô hạn XA giữ lại trước (đã xuất theo FEFO).
  const pairs = [...new Set([...lots.values()].map((l) => `${l.branchCode}|${l.sku}`))];
  const onHand = new Map<string, number>();
  if (pairs.length) {
    const rows = await trx.selectFrom('inventory_movements as m').innerJoin('branches as b', 'b.id', 'm.branch_id')
      .select(['b.code as branch_code', 'm.sku', sql<string>`SUM(m.qty)`.as('qty')])
      .where('m.tenant_id', '=', tenantId).where('m.sku', 'in', [...new Set([...lots.values()].map((l) => l.sku))]).where('m.doc_date', '<=', asOf)
      .groupBy(['b.code', 'm.sku']).execute();
    for (const r of rows) onHand.set(`${r.branch_code}|${r.sku}`, toNumber(r.qty));
  }
  const out = [];
  for (const key of pairs) {
    const group = [...lots.values()].filter((l) => `${l.branchCode}|${l.sku}` === key && l.qty > 0).sort((a, b) => b.expDate.localeCompare(a.expDate));
    let stock = onHand.get(key) ?? group.reduce((s, l) => s + l.qty, 0);
    for (const l of group) {
      const keep = Math.max(0, Math.min(l.qty, stock));
      stock -= keep;
      if (keep > 0) out.push({ ...l, received: l.qty, qty: keep, ...expiryState(l.expDate, asOf) });
    }
  }
  return { asOf, lots: out.sort((a, b) => a.expDate.localeCompare(b.expDate)) };
}

/**
 * TỔNG HỢP MUA HÀNG trong kỳ theo NCC / nhãn / ngành / nhóm / mã / chi nhánh (phiếu đã duyệt):
 * SL mua, SL tặng, tiền hàng trước CK, chiết khấu, giá trị nhập, thuế, hàng trả, chi phí phân bổ, thưởng / CK sau mua phân bổ,
 * giá trị thuần, giá vốn thực tế / ĐVT, còn nợ NCC (phần chưa trả của phiếu nhập chia theo giá trị dòng).
 */
export async function purchaseSummary(trx: Db, tenantId: string, ctx: Ctx, f: { from: string; to: string; groupBy: 'partner' | 'brand' | 'industry' | 'group' | 'sku' | 'branch' }) {
  const inRange = ctx.docs.filter((d) => d.status === 'approved' && d.docDate >= f.from && d.docDate <= f.to);
  const skus = [...new Set(ctx.docs.flatMap((d) => d.lines.map((l) => l.sku)).concat(ctx.docs.flatMap((d) => (d.allocation ?? []).map((a) => a.sku))))];
  const prods = skus.length ? await trx.selectFrom('products').select(['sku', 'name', 'brand_code', 'industry_code', 'group_code']).where('tenant_id', '=', tenantId).where('sku', 'in', skus).execute() : [];
  const pmap = new Map(prods.map((p) => [p.sku, p]));
  // Tên nhãn / ngành / nhóm hàng (danh mục DM11) để báo cáo hiện cả mã lẫn tên, không chỉ mã số.
  const classKind = f.groupBy === 'brand' || f.groupBy === 'industry' || f.groupBy === 'group' ? f.groupBy : null;
  const classNames = new Map<string, string>();
  if (classKind) {
    const codes = [...new Set(prods.map((p) => (classKind === 'brand' ? p.brand_code : classKind === 'industry' ? p.industry_code : p.group_code)).filter((x): x is string => Boolean(x)))];
    const found = codes.length ? await trx.selectFrom('item_classes').select(['kind', 'code', 'name', 'parent_code']).where('tenant_id', '=', tenantId).where('code', 'in', codes).where('kind', 'in', [classKind, 'group']).execute() : [];
    // Nhóm hàng trùng tên ở các nhãn khác nhau (vd "Sữa người lớn" của Fonterra và của Abbott) → ghi kèm tên nhãn / ngành cha.
    const parents = classKind === 'group' ? [...new Set(found.map((r) => r.parent_code).filter((x): x is string => Boolean(x)))] : [];
    const parentName = new Map((parents.length ? await trx.selectFrom('item_classes').select(['code', 'name']).where('tenant_id', '=', tenantId).where('code', 'in', parents).where('kind', '=', 'group').execute() : []).map((r) => [r.code, r.name]));
    for (const r of found) {
      if (r.kind !== classKind && classNames.has(r.code)) continue;
      const up = classKind === 'group' && r.parent_code ? parentName.get(r.parent_code) : undefined;
      classNames.set(r.code, up ? `${r.name} · ${up}` : r.name);
    }
  }
  // Số lượng cộng theo ĐVT NHỎ NHẤT (dòng nhập theo Thùng quy ra Lon) để cộng được giữa các phiếu; giữ thêm số theo ĐVT trên
  // hoá đơn (ĐVT của dòng phiếu) để đối chiếu với hoá đơn NCC.
  const units = await unitsOf(trx, tenantId, skus);
  const toBase = (sku: string, unit: string, qty: number) => qty * (ratioOf(units[sku] ?? [], unit) || 1);
  type Agg = { key: string; label: string; name: string; baseUnits: Set<string>; invoice: Map<string, number>; buyQty: number; giftQty: number; consumerGiftQty: number; returnQty: number; gross: number; discount: number; net: number; tax: number; returns: number; cost: number; rebate: number; openDebt: number; docs: Map<string, { id: string; docNo: string; kind: string; docDate: string }> };
  const rows = new Map<string, Agg>();
  /** [mã, tên] của dòng gom; label = "mã — tên" (mẫu in dùng). */
  const keyOf = (d: StoredDoc, sku: string): [string, string] => {
    const p = pmap.get(sku);
    const cls = (code: string | null | undefined, none: string): [string, string] => (code ? [code, classNames.get(code) ?? '(chưa khai tên ở DM11)'] : ['', none]);
    switch (f.groupBy) {
      case 'partner': return [d.partnerCode, ''];
      case 'branch': return [d.branchCode, ''];
      case 'brand': return cls(p?.brand_code, '(chưa có nhãn)');
      case 'industry': return cls(p?.industry_code, '(chưa có ngành)');
      case 'group': return cls(p?.group_code, '(chưa có nhóm)');
      default: return [sku, p?.name ?? ''];
    }
  };
  const agg = (d: StoredDoc, sku: string) => {
    const [k, name] = keyOf(d, sku);
    const label = k && name ? `${k} — ${name}` : k || name;
    let a = rows.get(k);
    if (!a) rows.set(k, (a = { key: k, label, name, baseUnits: new Set(), invoice: new Map(), buyQty: 0, giftQty: 0, consumerGiftQty: 0, returnQty: 0, gross: 0, discount: 0, net: 0, tax: 0, returns: 0, cost: 0, rebate: 0, openDebt: 0, docs: new Map() }));
    a.docs.set(d.id, { id: d.id, docNo: d.docNo, kind: d.kind, docDate: d.docDate });
    return a;
  };
  for (const d of inRange) {
    if (d.kind === 'receipt' || d.kind === 'return' || d.kind === 'exchange') {
      const c = computeDoc(d, []);
      // Còn nợ NCC: phiếu nhập = phần chưa trả; phiếu trả = khoản giảm nợ chưa trừ vào hoá đơn nào (số âm — trả không gắn
      // phiếu gốc); trả gắn phiếu gốc đã trừ thẳng vào nợ của phiếu nhập nên ở đây còn 0.
      const open = d.kind === 'receipt' || d.kind === 'return' ? await openOf(trx, tenantId, d.links.map((l) => l.eventId)) : 0;
      const total = c.beforeTax + c.tax;
      for (const l of c.lines.filter((x) => x.sku)) {
        const a = agg(d, l.sku);
        const bq = toBase(l.sku, l.unit, l.qty);
        a.baseUnits.add(baseUnitOf(units[l.sku] ?? []) || l.unit);
        const out = d.kind === 'return' || l.dir === 'out';
        if (out) { a.returnQty += bq; a.returns += l.beforeTax; if (total && d.kind === 'return') a.openDebt += Math.round((open * (l.beforeTax + l.tax)) / total); continue; }
        if (l.lineType === 'buy') { a.buyQty += bq; a.invoice.set(l.unit, (a.invoice.get(l.unit) ?? 0) + l.qty); } else a.giftQty += bq;
        if (l.lineType === 'gift_consumer') { a.consumerGiftQty += bq; continue; }
        const vat = d.priceIncludesVat && l.beforeTax ? 1 + l.tax / l.beforeTax : 1;
        a.gross += Math.round(l.gross / vat); a.discount += Math.round((l.lineDiscount + l.orderDiscount) / vat); a.net += l.beforeTax; a.tax += l.tax;
        if (total) a.openDebt += Math.round((open * (l.beforeTax + l.tax)) / total);
      }
    }
    if ((d.kind === 'cost' || d.kind === 'rebate') && d.allocation?.length) {
      const ref = refReceipts(d, ctx.docs)[0] as StoredDoc | undefined;
      for (const al of d.allocation) {
        const a = agg(f.groupBy === 'partner' && ref ? ref : d, al.sku);
        if (d.kind === 'cost') a.cost += al.amount; else a.rebate += al.amount;
      }
    }
  }
  const r4 = (x: number) => Math.round(x * 10000) / 10000;
  const list = [...rows.values()].map(({ docs, baseUnits, invoice, ...r }) => {
    const inv = [...invoice.entries()].filter(([, q]) => q);
    const units = { baseUnit: baseUnits.size === 1 ? [...baseUnits][0]! : baseUnits.size ? 'nhiều ĐVT' : '', invoiceUnit: inv.map(([u]) => u).join(', '),
      invoiceQty: inv.length === 1 ? r4(inv[0]![1]) : null, invoiceQtyText: inv.map(([u, q]) => `${r4(q).toLocaleString('vi-VN')} ${u}`).join(' + ') };
    Object.assign(r, { buyQty: r4(r.buyQty), giftQty: r4(r.giftQty), returnQty: r4(r.returnQty), consumerGiftQty: r4(r.consumerGiftQty) });
    const value = r.net - r.returns + r.cost - r.rebate;
    // Giá vốn / ĐVT: KM người bán chia vào giá (tính vào SL), KM người tiêu dùng không chia (như giá vốn thực tế của phiếu).
    const qty = r.buyQty + r.giftQty - r.consumerGiftQty - r.returnQty;
    // docList: các phiếu góp vào dòng (bấm mở phiếu ở MH11).
    return { ...r, ...units, documents: docs.size, docList: [...docs.values()].sort((x, y) => x.docDate.localeCompare(y.docDate) || x.docNo.localeCompare(y.docNo)), value, unitCost: f.groupBy === 'sku' && qty ? Math.round((value / qty) * 100) / 100 : null };
  }).sort((a, b) => b.value - a.value);
  return { from: f.from, to: f.to, groupBy: f.groupBy, rows: list };
}

/**
 * ĐỐI CHIẾU ĐƠN ĐẶT ↔ PHIẾU NHẬP (MH21) — theo vết: mỗi dòng = một đơn × một mã (đặt / đã nhận / đang chờ / chênh / lệch giá /
 * đổi mã / mã giao ngoài đơn + các phiếu nhập), kèm phiếu nhập NGOÀI ĐƠN (không theo đơn nào) trong kỳ. Lọc theo ngày đơn (phiếu
 * ngoài đơn: ngày phiếu), NCC, chi nhánh.
 */
export async function orderReconcileReport(trx: Db, tenantId: string, ctx: Ctx, f: { from?: string; to?: string; partnerCode?: string; branchCode?: string }) {
  const inRange = (d: StoredDoc) => (!f.from || d.docDate >= f.from) && (!f.to || d.docDate <= f.to) && (!f.partnerCode || d.partnerCode === f.partnerCode) && (!f.branchCode || d.branchCode === f.branchCode);
  const orders = ctx.docs.filter((d) => d.kind === 'order' && d.status === 'approved' && inRange(d));
  const recIds = new Set(orders.flatMap((o) => ctx.docs.filter((d) => d.kind === 'receipt' && (d.refIds ?? []).includes(o.id)).map((d) => d.id)));
  const units = await unitsOf(trx, tenantId, ctx.docs.filter((d) => d.kind === 'order' || recIds.has(d.id)).flatMap((d) => d.lines.map((l) => l.sku)));
  const rows = orders.flatMap((o) => orderReconcile(o, ctx.docs, units).map((l) => ({ orderId: o.id, orderNo: o.docNo, orderDate: o.docDate, partnerCode: o.partnerCode, branchCode: o.branchCode, ...l })));
  // Phiếu nhập ngoài đơn (không gắn đơn nào): mỗi mã một dòng, tình trạng "ngoài đơn".
  const outside = ctx.docs.filter((d) => d.kind === 'receipt' && d.status !== 'cancelled' && !(d.refIds ?? []).length && d.lines.some((l) => l.lineType === 'buy') && inRange(d));
  for (const d of outside) for (const l of d.lines.filter((x) => x.lineType === 'buy' && x.sku)) {
    const approved = d.status === 'approved';
    rows.push({ orderId: '', orderNo: '', orderDate: d.docDate, partnerCode: d.partnerCode, branchCode: d.branchCode, sku: l.sku, name: l.name, unit: l.unit, ordered: 0, received: approved ? l.qty : 0, pending: approved ? 0 : l.qty, diff: approved ? l.qty : 0,
      state: 'outside_order', orderPrice: null, receivedPrice: approved ? l.price : null, priceDiffPct: null, swappedTo: [], receipts: [{ id: d.id, docNo: d.docNo, docDate: d.docDate, status: d.status, sku: l.sku, qty: l.qty, unit: l.unit, price: l.price }],
      outsideReason: d.outsideOrder?.reason ?? '' } as (typeof rows)[number]);
  }
  const count = (s: string) => rows.filter((r) => r.state === s).length;
  return { rows, orders: orders.length, outsideReceipts: outside.length, summary: { full: count('full'), short: count('short'), excess: count('excess'), outside_order: count('outside_order'), sku_changed: count('sku_changed'), price_diff: rows.filter((r) => r.priceDiffPct !== null && Math.abs(r.priceDiffPct) >= 0.01).length } };
}

/**
 * VIỆC CẦN LÀM của phân hệ Mua hàng (trang Quy trình): phần mềm tự gom những việc kế toán phải xử lý, khỏi đi tìm từng màn.
 * Kèm số chứng từ theo loại / trạng thái để hiện trên từng bước của sơ đồ.
 */
export async function purchaseTodo(trx: Db, tenantId: string, ctx: Ctx, asOf = today()) {
  const byKind: Record<string, { draft: number; pending: number; approved: number }> = {};
  for (const d of ctx.docs) {
    const k = (byKind[d.kind] ??= { draft: 0, pending: 0, approved: 0 });
    if (d.status === 'draft') k.draft++; else if (d.status === 'pending_approval') k.pending++; else if (d.status === 'approved') k.approved++;
  }
  const orderUnits = await unitsForOrders(trx, tenantId, ctx.docs);
  const openOrders = ctx.docs.filter((d) => d.kind === 'order' && d.status === 'approved' && !orderProgress(d, ctx.docs, undefined, orderUnits).done);
  const blocked = ctx.docs.filter((d) => (d.status === 'draft' || d.status === 'pending_approval') && (d.checks ?? []).some((c) => c.level === 'error'));
  const due = await dueList(trx, tenantId, ctx, { asOf });
  const overdue = due.rows.filter((r) => r.bucket >= 2), dueToday = due.rows.filter((r) => r.bucket === 1), soon = due.rows.filter((r) => r.daysToDue > 0 && r.daysToDue <= ctx.settings.warnDays);
  const lots = (await lotStock(trx, tenantId, ctx, asOf)).lots;
  const rebates = (await rebateOverview(trx, tenantId, ctx, asOf.slice(0, 7))).filter((r) => r.amount > 0 && (!r.doc || r.doc.diff !== 0 || r.doc.status !== 'approved'));
  const costs = ctx.docs.filter((d) => d.kind === 'cost' && d.status !== 'cancelled' && !d.refIds?.length);
  const giftOver = giftLedger(ctx).rows.filter((r) => r.onHand < 0);
  const sum = (rs: { remaining: number }[]) => rs.reduce((s, r) => s + r.remaining, 0);
  type Item = { key: string; level: 'error' | 'warn' | 'info'; text: string; count: number; amount?: number; path: string };
  const items: Item[] = [];
  const pending = ctx.docs.filter((d) => d.status === 'pending_approval');
  if (pending.length) items.push({ key: 'pending', level: 'warn', text: 'Chứng từ chờ duyệt', count: pending.length, path: '/purchasing/documents?status=pending_approval' });
  if (blocked.length) items.push({ key: 'blocked', level: 'error', text: 'Phiếu còn lỗi chặn duyệt (hạn mức, lô, trùng hoá đơn…)', count: blocked.length, path: '/purchasing/documents?errors=1' });
  if (overdue.length) items.push({ key: 'overdue', level: 'error', text: 'Khoản nợ NCC quá hạn', count: overdue.length, amount: sum(overdue), path: '/purchasing/credit-limits?tab=due' });
  if (dueToday.length) items.push({ key: 'due', level: 'warn', text: 'Khoản nợ NCC đến hạn hôm nay', count: dueToday.length, amount: sum(dueToday), path: '/purchasing/credit-limits?tab=due' });
  if (soon.length) items.push({ key: 'soon', level: 'info', text: `Khoản nợ sắp đến hạn (${ctx.settings.warnDays} ngày tới)`, count: soon.length, amount: sum(soon), path: '/purchasing/credit-limits?tab=due' });
  if (openOrders.length) items.push({ key: 'orders', level: 'info', text: 'Đơn đặt hàng chưa nhận đủ hàng', count: openOrders.length, amount: openOrders.reduce((s, d) => { const p = orderProgress(d, ctx.docs, undefined, orderUnits); return s + (p.ordered ? (d.totals.total * p.remaining) / p.ordered : 0); }, 0), path: '/purchasing/documents?kind=order' });
  const exp = lots.filter((l) => l.level === 'expired'), near = lots.filter((l) => l.level === 'm7' || l.level === 'm15' || l.level === 'm30');
  if (exp.length) items.push({ key: 'expired', level: 'error', text: 'Lô hàng đã hết hạn còn tồn', count: exp.length, path: '/purchasing/lot-expiry' });
  if (near.length) items.push({ key: 'near', level: 'warn', text: 'Lô hàng còn ≤ 30 ngày hết hạn', count: near.length, path: '/purchasing/lot-expiry' });
  if (rebates.length) items.push({ key: 'rebates', level: 'info', text: 'Thưởng đã đạt chưa lập / chưa hạch toán / có chênh', count: rebates.length, amount: rebates.reduce((s, r) => s + r.amount, 0), path: '/purchasing/rebates' });
  if (costs.length) items.push({ key: 'costs', level: 'warn', text: 'Chi phí mua hàng chưa phân bổ vào phiếu nhập', count: costs.length, path: '/purchasing/cost-allocation' });
  // Phiếu nhập ngoài đơn (ngoại lệ, đã duyệt) kế toán chưa rà soát — xử lý riêng.
  const outside = ctx.docs.filter((d) => d.kind === 'receipt' && d.status === 'approved' && d.outsideOrder?.by && !d.outsideOrder.reviewedBy);
  if (outside.length) items.push({ key: 'outside', level: 'warn', text: 'Phiếu nhập ngoài đơn (không theo đơn đặt) chưa rà soát', count: outside.length, amount: outside.reduce((s, d) => s + d.totals.total, 0), path: '/purchasing/documents?outside-order=pending' });
  if (giftOver.length) items.push({ key: 'gifts', level: 'error', text: 'Quà xuất vượt tồn', count: giftOver.length, path: '/purchasing/gifts' });
  // Hoá đơn NCC (MH22): còn dòng chưa nhận diện mã → phải chọn mã (phần mềm học) thì phiếu nhập mới lấy đủ dòng; chưa có phiếu nhập → lập phiếu.
  const invs = await trx.selectFrom('supplier_invoices as i').select(['i.id', 'i.partner_code', 'i.invoice_series', 'i.invoice_no', 'i.total',
    sql<string>`(SELECT COUNT(*) FROM supplier_invoice_lines l WHERE l.invoice_id = i.id AND l.sku IS NULL)`.as('unmatched')])
    .where('i.tenant_id', '=', tenantId).where('i.status', '=', 'active').execute();
  const invUnmatched = invs.filter((x) => toNumber(x.unmatched) > 0);
  if (invUnmatched.length) items.push({ key: 'inv_unmatched', level: 'error', text: 'Hoá đơn NCC còn dòng chưa nhận diện mã — chọn mã để phần mềm học, phiếu nhập mới lấy đủ dòng', count: invUnmatched.length, amount: invUnmatched.reduce((s, x) => s + toNumber(x.total), 0), path: '/purchasing/supplier-invoices?state=unmatched' });
  const rcpts = ctx.docs.filter((d) => d.kind === 'receipt' && d.status !== 'cancelled' && d.invoice?.no);
  const invNoReceipt = invs.filter((x) => !rcpts.some((d) => d.partnerCode === x.partner_code && sameInvoice({ no: d.invoice!.no, series: d.invoice!.serial }, { no: x.invoice_no, series: x.invoice_series })));
  if (invNoReceipt.length) items.push({ key: 'inv_no_receipt', level: 'warn', text: 'Hoá đơn NCC chưa có phiếu nhập', count: invNoReceipt.length, amount: invNoReceipt.reduce((s, x) => s + toNumber(x.total), 0), path: '/purchasing/supplier-invoices?state=no_receipt' });
  const drafts = ctx.docs.filter((d) => d.status === 'draft');
  if (drafts.length) items.push({ key: 'drafts', level: 'info', text: 'Phiếu nháp chưa gửi duyệt', count: drafts.length, path: '/purchasing/documents?status=draft' });
  return { asOf, byKind, items };
}
