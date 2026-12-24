/** Tính giá vốn bình quân tháng (đọc nhập, xuất, tồn; không ghi sổ). */
import { sql } from 'kysely';
import { type Db } from '../../db/client.js';
import { type Period, firstDay, lastDay, prevOf, key, round4, parsePeriod, cmp } from './costing-common.js';

export interface CostRow {
  group: string;
  sku: string;
  openingQty: number;
  openingValue: number;
  inQty: number;
  inValue: number;
  unitCost: number;
  outQty: number;
  closingQty: number;
  /** Phần tồn quà KM người tiêu dùng (giá 0): đầu kỳ, nhập, xuất tặng. */
  giftOpening: number;
  giftIn: number;
  giftOut: number;
}

/** Tổng hợp hàng vào / ra trong tháng theo (nhóm, mặt hàng, loại, nhóm bên kia). */
async function monthFlows(trx: Db, tenantId: string, p: Period) {
  const res = await sql<{ grp: string; sku: string; kind: string; reason: string | null; priced: boolean; excl: boolean; cgrp: string | null; qty: string; amount: string; valued_qty: string; unvalued_qty: string }>`
    SELECT COALESCE(b.accounting_unit_id, 0)::text AS grp, m.sku, m.kind, m.reason_code AS reason, m.priced_at_sale AS priced, m.exclude_cost AS excl,
           CASE WHEN m.counter_branch_id IS NULL THEN NULL ELSE COALESCE(cb.accounting_unit_id, 0)::text END AS cgrp,
           SUM(m.qty) AS qty,
           COALESCE(SUM(m.amount), 0) AS amount,
           SUM(CASE WHEN m.amount IS NULL THEN 0 ELSE m.qty END) AS valued_qty,
           SUM(CASE WHEN m.amount IS NULL THEN m.qty ELSE 0 END) AS unvalued_qty
      FROM inventory_movements m
      JOIN branches b ON b.id = m.branch_id
      LEFT JOIN branches cb ON cb.id = m.counter_branch_id
     WHERE m.tenant_id = ${tenantId}
       AND m.doc_date BETWEEN ${firstDay(p)}::date AND ${lastDay(p)}::date
     GROUP BY 1, 2, 3, 4, 5, 6, 7`.execute(trx);
  return res.rows.map((r) => ({ group: r.grp, sku: r.sku, kind: r.kind, reason: r.reason, pricedAtSale: r.priced, excludeCost: r.excl, counterGroup: r.cgrp, qty: Number(r.qty), amount: Number(r.amount), valuedQty: Number(r.valued_qty), unvaluedQty: Number(r.unvalued_qty) }));
}

/**
 * Cờ tính giá vốn trên lý do. Chứng từ không ghi lý do dùng lý do mặc định của loại chứng từ (flags.default).
 */
async function costReasonRules(trx: Db, tenantId: string) {
  const rows = await trx.selectFrom('posting_reasons').select(['code', 'flags']).where('tenant_id', '=', tenantId).execute();
  const flag = (code: string | null, name: string, fallbackDefault: string) => {
    const r = code ? rows.find((x) => x.code === code) : rows.find((x) => (x.flags as Record<string, unknown>)?.default === fallbackDefault);
    return Boolean((r?.flags as Record<string, unknown> | undefined)?.[name]);
  };
  return {
    returnAtOpening: (code: string | null) => flag(code, 'returnAtOpeningCost', 'purchase_return'),
    excluded: (code: string | null) => flag(code, 'excludeFromCost', 'stock_adjustment:increase'),
  };
}

/** Giá trị hàng trả nhà cung cấp đưa vào công thức đơn giá, định giá theo tồn đầu. */
export function returnValue(qty: number, amount: number, openingQty: number, openingValue: number): number {
  if (!amount || !qty) return 0;
  const oq = openingQty > 0 ? openingQty : 0;
  const ov = openingQty > 0 ? openingValue : 0;
  const unitReturn = amount / qty;
  const unitOpening = oq > 0 ? ov / oq : 0;
  if (oq > 0 && unitReturn <= unitOpening) return Math.round(qty * unitOpening);
  if (amount <= ov) return amount;
  if (qty <= oq) return ov;
  return Math.round(ov + (qty - oq) * unitReturn);
}

/** Đơn giá đã nhập từ Excel của một tháng (theo mã hàng). */
export async function importedUnits(trx: Db, tenantId: string, p: Period): Promise<Map<string, number>> {
  const res = await sql<{ sku: string; unit_cost: string }>`
    SELECT DISTINCT ON (sku) sku, unit_cost FROM inventory_costs
     WHERE tenant_id = ${tenantId} AND year = ${p.year} AND month = ${p.month} AND cost_source = 'import'
     ORDER BY sku, cost_group`.execute(trx);
  return new Map(res.rows.map((r) => [r.sku, Number(r.unit_cost)]));
}

/**
 * Tính đơn giá một tháng và ghi inventory_costs. Trả về đơn giá theo (nhóm, mặt hàng).
 * `imports`: đơn giá nhập từ Excel theo mã hàng (thay toàn bộ giá đã nhập của tháng); bỏ trống thì giữ giá đã nhập trước đó.
 */
/** Kết quả tính một tháng: đơn giá theo (nhóm, mã) + SL hàng tặng khách lấy từ phần quà giá 0 theo (chứng từ, mã). */
interface MonthResult { rows: Map<string, CostRow>; giftCovered: Map<string, number> }

export async function computeMonth(trx: Db, tenantId: string, p: Period, imports?: Map<string, number>): Promise<MonthResult> {
  const imported = imports ?? (await importedUnits(trx, tenantId, p));
  const prev = prevOf(p);
  const prevRows = await trx.selectFrom('inventory_costs').selectAll()
    .where('tenant_id', '=', tenantId).where('year', '=', prev.year).where('month', '=', prev.month).execute();
  const lastUnits = await sql<{ cost_group: string; sku: string; unit_cost: string }>`
    SELECT DISTINCT ON (cost_group, sku) cost_group::text, sku, unit_cost FROM inventory_costs
     WHERE tenant_id = ${tenantId} AND unit_cost > 0 AND (year * 12 + month) < ${p.year * 12 + p.month}
     ORDER BY cost_group, sku, year DESC, month DESC`.execute(trx);
  const fallback = new Map(lastUnits.rows.map((r) => [key(r.cost_group, r.sku), Number(r.unit_cost)]));

  const rows = new Map<string, CostRow>();
  const row = (group: string, sku: string) => {
    let r = rows.get(key(group, sku));
    if (!r) {
      r = { group, sku, openingQty: 0, openingValue: 0, inQty: 0, inValue: 0, unitCost: 0, outQty: 0, closingQty: 0, giftOpening: 0, giftIn: 0, giftOut: 0 };
      rows.set(key(group, sku), r);
    }
    return r;
  };
  for (const pr of prevRows) {
    const r = row(pr.cost_group, pr.sku);
    // Tồn đầu tính đơn giá = tồn cuối tháng trước trừ phần quà giá 0 (quà mang sang riêng).
    r.giftOpening = Number(pr.gift_qty ?? 0);
    r.openingQty = Number(pr.closing_qty) - r.giftOpening;
    r.openingValue = Number(pr.closing_value);
  }

  const flows = await monthFlows(trx, tenantId, p);
  const rules = await costReasonRules(trx, tenantId);
  // Hàng nhận từ nhóm khác chưa có giá: định giá ở lượt 2 theo đơn giá nhóm gửi.
  const pendingExternal: { group: string; sku: string; counterGroup: string; qty: number }[] = [];
  // Hàng trả nhà cung cấp: định giá theo tồn đầu sau khi gom đủ (số dương).
  const returns = new Map<string, { qty: number; amount: number }>();
  for (const f of flows) {
    const r = row(f.group, f.sku);
    r.closingQty += f.qty;
    const external = f.counterGroup !== null && f.counterGroup !== f.group;
    if (f.kind === 'sale' && f.pricedAtSale) {
      // Bán theo giá bán: trừ khỏi cả tử và mẫu của công thức đơn giá.
      r.inQty += f.qty;
      r.inValue += f.amount;
      continue;
    }
    switch (f.kind) {
      case 'purchase':
        // Quà KM người tiêu dùng nhận kèm phiếu mua: vào tồn nhưng không vào đơn giá (không kéo giá vốn hàng bán xuống).
        if (f.excludeCost) { r.giftIn += f.qty; break; }
        r.inQty += f.qty;
        r.inValue += f.amount;
        break;
      case 'purchase_return': {
        if (!rules.returnAtOpening(f.reason)) {
          // Lý do trả khác: lấy đúng thành tiền − thuế trên phiếu.
          r.inQty += f.qty;
          r.inValue += f.amount;
          break;
        }
        const k = key(f.group, f.sku);
        const cur = returns.get(k) ?? { qty: 0, amount: 0 };
        cur.qty += -f.qty;
        cur.amount += -f.amount;
        returns.set(k, cur);
        break;
      }
      case 'adjust_in':
        if (rules.excluded(f.reason)) break;
        r.inQty += f.valuedQty;
        r.inValue += f.amount;
        break;
      case 'transfer_in':
        if (external) {
          r.inQty += f.valuedQty;
          r.inValue += f.amount;
          if (f.unvaluedQty) pendingExternal.push({ group: f.group, sku: f.sku, counterGroup: f.counterGroup!, qty: f.unvaluedQty });
        }
        break;
      case 'transfer_out':
        if (external) r.outQty += -f.qty;
        break;
      default: // sale, sale_return, adjust_out
        r.outQty += -f.qty;
    }
  }

  for (const [k, ret] of returns) {
    const r = rows.get(k)!;
    r.inQty -= ret.qty;
    r.inValue -= returnValue(ret.qty, ret.amount, r.openingQty, r.openingValue);
  }

  // Mã hàng có trong bảng giá nhập mà tháng này không phát sinh: vẫn giữ một dòng (nhóm 0) để không mất giá đã nhập.
  const seen = new Set([...rows.values()].map((r) => r.sku));
  for (const sku of imported.keys()) if (!seen.has(sku)) row('0', sku);
  const unitOf = (r: CostRow) => {
    const fixed = imported.get(r.sku);
    if (fixed !== undefined) return round4(fixed);
    const oq = r.openingQty > 0 ? r.openingQty : 0;
    const ov = r.openingQty > 0 ? r.openingValue : 0;
    const q = oq + r.inQty;
    return q > 0 ? round4((ov + r.inValue) / q) : fallback.get(key(r.group, r.sku)) ?? 0;
  };
  for (const r of rows.values()) r.unitCost = unitOf(r);
  if (pendingExternal.length) {
    for (const x of pendingExternal) {
      const sender = rows.get(key(x.counterGroup, x.sku));
      const unit = sender?.unitCost ?? fallback.get(key(x.counterGroup, x.sku)) ?? 0;
      const r = row(x.group, x.sku);
      r.inQty += x.qty;
      r.inValue += Math.round(x.qty * unit);
    }
    for (const r of rows.values()) r.unitCost = unitOf(r);
  }
  // Hàng tặng khách xuất ra: lấy từ phần quà giá 0 trước (theo ngày chứng từ), hết phần quà mới lấy hàng thường.
  const giftCovered = new Map<string, number>();
  const giftSales = await sql<{ event_id: string; grp: string; sku: string; qty: string }>`
    SELECT m.event_id::text, COALESCE(b.accounting_unit_id, 0)::text AS grp, m.sku, SUM(m.qty) AS qty
      FROM inventory_movements m JOIN branches b ON b.id = m.branch_id
     WHERE m.tenant_id = ${tenantId} AND m.kind = 'sale' AND m.is_gift
       AND m.doc_date BETWEEN ${firstDay(p)}::date AND ${lastDay(p)}::date
     GROUP BY m.event_id, 2, m.sku, m.doc_date HAVING SUM(m.qty) < 0
     ORDER BY m.doc_date, m.event_id`.execute(trx);
  for (const g of giftSales.rows) {
    const r = rows.get(key(g.grp, g.sku));
    if (!r) continue;
    const avail = r.giftOpening + r.giftIn - r.giftOut;
    const take = Math.min(avail, -Number(g.qty));
    if (take <= 0) continue;
    r.giftOut += take;
    r.outQty -= take; // phần lấy từ quà không phải hàng thường xuất
    giftCovered.set(`${g.event_id}|${g.sku}`, (giftCovered.get(`${g.event_id}|${g.sku}`) ?? 0) + take);
  }
  for (const r of rows.values()) r.closingQty += r.openingQty + r.giftOpening;

  await trx.deleteFrom('inventory_costs').where('tenant_id', '=', tenantId).where('year', '=', p.year).where('month', '=', p.month).execute();
  const values = [...rows.values()]
    .filter((r) => r.openingQty || r.inQty || r.outQty || r.closingQty || r.giftOpening || r.giftIn || imported.has(r.sku))
    .map((r) => ({
      cost_source: imported.has(r.sku) ? 'import' : 'computed',
      tenant_id: tenantId,
      cost_group: r.group,
      year: p.year,
      month: p.month,
      sku: r.sku,
      opening_qty: r.openingQty,
      opening_value: Math.round(r.openingValue),
      in_qty: r.inQty,
      in_value: Math.round(r.inValue),
      unit_cost: r.unitCost,
      out_qty: r.outQty,
      closing_qty: r.closingQty,
      // Phần quà giá 0 nằm trong tồn cuối nhưng không có giá trị.
      gift_qty: round4(Math.max(0, r.giftOpening + r.giftIn - r.giftOut)),
      closing_value: r.closingQty - (r.giftOpening + r.giftIn - r.giftOut) > 0 ? Math.round((r.closingQty - (r.giftOpening + r.giftIn - r.giftOut)) * r.unitCost) : 0,
    }));
  for (let i = 0; i < values.length; i += 1000) await trx.insertInto('inventory_costs').values(values.slice(i, i + 1000)).execute();
  return { rows, giftCovered };
}

/** Các tháng còn thiếu (chưa tính) trước tháng p, kể từ tháng có phát sinh sớm nhất. */
export async function missingMonthsBefore(trx: Db, tenantId: string, p: Period): Promise<Period[]> {
  const first = await sql<{ d: string | null }>`
    SELECT MIN(doc_date)::text AS d FROM inventory_movements WHERE tenant_id = ${tenantId}`.execute(trx);
  if (!first.rows[0]?.d) return [];
  const earliest = parsePeriod(first.rows[0].d.slice(0, 7));
  const out: Period[] = [];
  for (let m = prevOf(p); cmp(m, earliest) >= 0; m = prevOf(m)) {
    const has = await trx.selectFrom('inventory_costs').select('id').where('tenant_id', '=', tenantId).where('year', '=', m.year).where('month', '=', m.month).limit(1).executeTakeFirst();
    if (has) break;
    out.unshift(m);
  }
  return out;
}

export interface CogsMovement {
  eventId: string;
  branchId: string;
  branchCode: string;
  branchName: string;
  group: string;
  kind: string;
  sku: string;
  reasonCode: string | null;
  isGift: boolean;
  counterBranchId: string | null;
  counterCode: string | null;
  counterName: string | null;
  counterGroup: string | null;
  qty: number;
}

export async function unvaluedMovements(trx: Db, tenantId: string, p: Period): Promise<CogsMovement[]> {
  const res = await sql<{ event_id: string; branch_id: string; code: string; name: string; grp: string; kind: string; sku: string; reason_code: string | null; is_gift: boolean; counter_branch_id: string | null; ccode: string | null; cname: string | null; cgrp: string | null; qty: string }>`
    SELECT m.event_id::text, m.branch_id, b.code, b.name, COALESCE(b.accounting_unit_id, 0)::text AS grp, m.kind, m.sku, m.reason_code, m.is_gift,
           m.counter_branch_id, cb.code AS ccode, cb.name AS cname,
           CASE WHEN cb.id IS NULL THEN NULL ELSE COALESCE(cb.accounting_unit_id, 0)::text END AS cgrp,
           SUM(m.qty) AS qty
      FROM inventory_movements m
      JOIN branches b ON b.id = m.branch_id
      LEFT JOIN branches cb ON cb.id = m.counter_branch_id
     WHERE m.tenant_id = ${tenantId} AND m.amount IS NULL
       AND m.kind IN ('sale', 'sale_return', 'transfer_out', 'transfer_in', 'adjust_out', 'adjust_in')
       AND m.doc_date BETWEEN ${firstDay(p)}::date AND ${lastDay(p)}::date
     GROUP BY m.event_id, m.branch_id, b.code, b.name, 5, m.kind, m.sku, m.reason_code, m.is_gift, m.counter_branch_id, cb.code, cb.name, 13
     HAVING SUM(m.qty) <> 0`.execute(trx);
  return res.rows.map((r) => ({ eventId: r.event_id, branchId: r.branch_id, branchCode: r.code, branchName: r.name, group: r.grp, kind: r.kind, sku: r.sku, reasonCode: r.reason_code, isGift: r.is_gift, counterBranchId: r.counter_branch_id, counterCode: r.ccode, counterName: r.cname, counterGroup: r.cgrp, qty: Number(r.qty) }));
}
