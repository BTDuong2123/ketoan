/** Tồn, bán, hàng đang về và mức tồn tối đa. */
import { sql } from 'kysely';
import { z } from 'zod';
import { normalizeFormula, type FormulaConfig, type ProductUnit, type TransferMode } from '@ketoan/contracts/purchasing';
import { toNumber, type Db } from '../../db/client.js';
import { Errors } from '../../core/errors.js';
import { addDays, json } from './max-stock-common.js';
import { hierarchy, defaultWh, treeOf } from './hierarchy.js';

/* ------------------------------------------------------------------ số liệu kho */

/** Tồn theo (chi nhánh, kho, mã). Dòng không ghi kho tính vào kho mặc định của chi nhánh. */
export async function stockRows(trx: Db, tenantId: string, branchIds: string[], skus?: string[]) {
  if (!branchIds.length) return [];
  let q = trx.selectFrom('inventory_movements').select(['branch_id', 'warehouse_code', 'sku', sql<string>`SUM(qty)`.as('qty')])
    .where('tenant_id', '=', tenantId).where('branch_id', 'in', branchIds).groupBy(['branch_id', 'warehouse_code', 'sku']);
  if (skus) q = q.where('sku', 'in', skus.length ? skus : ['']);
  return (await q.execute()).map((r) => ({ branchId: String(r.branch_id), warehouse: r.warehouse_code, sku: r.sku, qty: toNumber(r.qty) }));
}

/** Bán theo ngày (xuất bán − khách trả) trong days ngày gần nhất tính tới asOf: day = số ngày lùi (0 = asOf). */
export async function salesRows(trx: Db, tenantId: string, branchIds: string[], days: number, asOf: string) {
  if (!branchIds.length) return [];
  const from = addDays(asOf, -(Math.max(1, days) - 1));
  const rows = await trx.selectFrom('inventory_movements').select(['branch_id', 'sku', sql<string>`(${asOf}::date - doc_date)`.as('d'), sql<string>`-SUM(qty)`.as('qty')])
    .where('tenant_id', '=', tenantId).where('branch_id', 'in', branchIds).where('kind', 'in', ['sale', 'sale_return'])
    .where('doc_date', '>=', from).where('doc_date', '<=', asOf).groupBy(['branch_id', 'sku', 'doc_date']).execute();
  return rows.map((r) => ({ branchId: String(r.branch_id), sku: r.sku, day: Number(r.d), qty: toNumber(r.qty) }));
}

/** Bán tháng liền kề (tháng trước tháng của asOf), theo mã, cộng các chi nhánh. */
export async function lastMonthSales(trx: Db, tenantId: string, branchIds: string[], asOf: string) {
  if (!branchIds.length) return new Map<string, number>();
  const first = `${asOf.slice(0, 7)}-01`;
  const from = addDays(first, -1).slice(0, 7) + '-01';
  const rows = await trx.selectFrom('inventory_movements').select(['sku', sql<string>`-SUM(qty)`.as('qty')])
    .where('tenant_id', '=', tenantId).where('branch_id', 'in', branchIds).where('kind', 'in', ['sale', 'sale_return'])
    .where('doc_date', '>=', from).where('doc_date', '<', first).groupBy('sku').execute();
  return new Map(rows.map((r) => [r.sku, toNumber(r.qty)]));
}

/**
 * Hàng đi đường: theo từng lần chuyển (cặp phiếu xuất / nhận cùng nhóm chuyển, như bảng kê chuyển kho) số xuất − số đã nhận,
 * tính về đầu NHẬN. Chỉ xét các lần chuyển trong 90 ngày (cũ hơn coi như đã xử lý).
 */
export async function inTransitRows(trx: Db, tenantId: string, branchIds: string[], asOf: string) {
  if (!branchIds.length) return [];
  const from = addDays(asOf, -90);
  const res = await sql<{ to_id: string | null; sku: string; pending: string }>`
    WITH t AS (
      SELECT m.kind, m.branch_id, m.counter_branch_id, m.sku, m.qty,
             COALESCE(NULLIF(e.payload->'extra'->>'transferGroup', ''), 'ev:' || e.id::text) AS grp
        FROM inventory_movements m JOIN accounting_events e ON e.id = m.event_id
       WHERE m.tenant_id = ${tenantId} AND m.kind IN ('transfer_out', 'transfer_in') AND m.doc_date >= ${from}::date
    ), g AS (
      SELECT grp, sku,
             COALESCE(MAX(branch_id) FILTER (WHERE kind = 'transfer_in'), MAX(counter_branch_id) FILTER (WHERE kind = 'transfer_out')) AS to_id,
             COALESCE(-SUM(qty) FILTER (WHERE kind = 'transfer_out'), 0) AS out_qty,
             COALESCE(SUM(qty) FILTER (WHERE kind = 'transfer_in'), 0) AS in_qty
        FROM t GROUP BY grp, sku
    )
    SELECT to_id::text AS to_id, sku, SUM(out_qty - in_qty)::text AS pending FROM g
     WHERE out_qty > in_qty GROUP BY to_id, sku`.execute(trx);
  const ids = new Set(branchIds);
  return res.rows.filter((r) => r.to_id && ids.has(r.to_id)).map((r) => ({ branchId: r.to_id!, sku: r.sku, qty: toNumber(r.pending) }));
}

/** Quy cách thùng của mã: ĐVT mua mặc định (tỉ lệ > 1), không có thì ĐVT lớn nhất. */
export function packOf(us: ProductUnit[] | undefined): { pack?: number; packUnit?: string; baseUnit: string } {
  const list = us ?? [];
  const base = list.find((u) => Number(u.ratio) === 1)?.unit ?? list[0]?.unit ?? '';
  const buy = list.find((u) => u.isPurchaseDefault && u.ratio > 1) ?? [...list].filter((u) => u.ratio > 1).sort((a, b) => b.ratio - a.ratio)[0];
  return buy ? { pack: buy.ratio, packUnit: buy.unit, baseUnit: base } : { baseUnit: base };
}

/* ------------------------------------------------------------------ tồn max */

export interface LevelRow { branchCode: string; warehouseCode: string; sku: string; max: number; min: number; source: string; note: string; updatedBy: string; updatedAt: string }

export async function listLevels(trx: Db, tenantId: string, f: { branchCodes?: string[]; skus?: string[] } = {}): Promise<LevelRow[]> {
  let q = trx.selectFrom('stock_levels').selectAll().where('tenant_id', '=', tenantId);
  if (f.branchCodes) q = q.where('branch_code', 'in', f.branchCodes.length ? f.branchCodes : ['']);
  if (f.skus) q = q.where('sku', 'in', f.skus.length ? f.skus : ['']);
  return (await q.orderBy('branch_code').orderBy('sku').execute()).map((r) => ({
    branchCode: r.branch_code, warehouseCode: r.warehouse_code, sku: r.sku, max: toNumber(r.max_qty), min: toNumber(r.min_qty), source: r.source, note: r.note, updatedBy: r.updated_by, updatedAt: new Date(r.updated_at as unknown as string).toISOString(),
  }));
}

export const levelInputSchema = z.object({
  branchCode: z.string().trim().min(1), warehouseCode: z.string().trim().default(''), sku: z.string().trim().min(1),
  max: z.number().finite().min(0, 'Tồn max không âm'), min: z.number().finite().min(0, 'Tồn min không âm').default(0), note: z.string().max(300).default(''),
  /** true = xoá dòng (thôi khai max). */
  remove: z.boolean().optional(),
});

export type LevelInput = z.infer<typeof levelInputSchema>;

/** Ghi hàng loạt tồn max (nhập Excel, áp gợi ý, sửa ô). Kho trống = kho mặc định của chi nhánh. Mã phải có trong danh mục. */
export async function saveLevels(trx: Db, tenantId: string, actor: string, items: LevelInput[], source = 'manual') {
  if (!items.length) return { saved: 0, removed: 0 };
  const { branches } = await hierarchy(trx, tenantId);
  const byCode = new Map(branches.map((b) => [b.code, b]));
  const skus = [...new Set(items.map((i) => i.sku))];
  const known = new Set((await trx.selectFrom('products').select('sku').where('tenant_id', '=', tenantId).where('sku', 'in', skus).execute()).map((r) => r.sku));
  let saved = 0, removed = 0;
  for (const [i, it] of items.entries()) {
    const b = byCode.get(it.branchCode);
    if (!b) throw Errors.validation(`Dòng ${i + 1}: không có chi nhánh ${it.branchCode}`);
    if (!known.has(it.sku)) throw Errors.validation(`Dòng ${i + 1}: mã ${it.sku} chưa có trong danh mục mặt hàng`);
    const wh = it.warehouseCode || defaultWh(b);
    if (it.warehouseCode && !b.warehouses.some((w) => w.code === it.warehouseCode)) throw Errors.validation(`Dòng ${i + 1}: chi nhánh ${it.branchCode} không có kho ${it.warehouseCode}`);
    if (it.min > 0 && it.max > 0 && it.min > it.max) throw Errors.validation(`Dòng ${i + 1} (${it.sku}): tồn min lớn hơn tồn max`);
    if (it.remove) {
      const r = await trx.deleteFrom('stock_levels').where('tenant_id', '=', tenantId).where('branch_code', '=', it.branchCode).where('warehouse_code', '=', wh).where('sku', '=', it.sku).executeTakeFirst();
      removed += Number(r.numDeletedRows ?? 0);
      continue;
    }
    await trx.insertInto('stock_levels').values({ tenant_id: tenantId, branch_code: it.branchCode, warehouse_code: wh, sku: it.sku, max_qty: it.max, min_qty: it.min, source, note: it.note, updated_by: actor })
      .onConflict((oc) => oc.columns(['tenant_id', 'branch_code', 'warehouse_code', 'sku']).doUpdateSet({ max_qty: it.max, min_qty: it.min, source, note: it.note, updated_by: actor, updated_at: new Date() }))
      .execute();
    saved++;
  }
  return { saved, removed };
}

/* ------------------------------------------------------------------ cài riêng từng mã */

export interface SkuSetting { sku: string; windowDays: number | null; coverDays: number | null; transferMode: TransferMode; note: string }

export async function listSkuSettings(trx: Db, tenantId: string, skus?: string[]): Promise<SkuSetting[]> {
  let q = trx.selectFrom('stock_sku_settings').selectAll().where('tenant_id', '=', tenantId);
  if (skus) q = q.where('sku', 'in', skus.length ? skus : ['']);
  return (await q.orderBy('sku').execute()).map((r) => ({ sku: r.sku, windowDays: r.window_days, coverDays: r.cover_days === null ? null : toNumber(r.cover_days), transferMode: r.transfer_mode as TransferMode, note: r.note }));
}

export const skuSettingSchema = z.object({
  sku: z.string().trim().min(1), windowDays: z.number().int().min(1).max(120).nullable().default(null), coverDays: z.number().positive().max(365).nullable().default(null),
  transferMode: z.enum(['auto', 'pack', 'unit']).default('auto'), note: z.string().max(300).default(''), remove: z.boolean().optional(),
});

export async function saveSkuSettings(trx: Db, tenantId: string, actor: string, items: z.infer<typeof skuSettingSchema>[]) {
  for (const it of items) {
    if (it.remove || (it.windowDays === null && it.coverDays === null && it.transferMode === 'auto' && !it.note)) {
      await trx.deleteFrom('stock_sku_settings').where('tenant_id', '=', tenantId).where('sku', '=', it.sku).execute();
      continue;
    }
    const v = { window_days: it.windowDays, cover_days: it.coverDays, transfer_mode: it.transferMode, note: it.note, updated_by: actor, updated_at: new Date() };
    await trx.insertInto('stock_sku_settings').values({ tenant_id: tenantId, sku: it.sku, ...v }).onConflict((oc) => oc.columns(['tenant_id', 'sku']).doUpdateSet(v)).execute();
  }
  return { saved: items.length };
}

/* ------------------------------------------------------------------ công thức */

export async function getFormula(trx: Db, tenantId: string, branchCode: string): Promise<{ config: FormulaConfig; saved: boolean; updatedBy: string; updatedAt: string | null }> {
  const r = await trx.selectFrom('order_formulas').selectAll().where('tenant_id', '=', tenantId).where('branch_code', '=', branchCode).executeTakeFirst();
  return { config: normalizeFormula(r ? json<Partial<FormulaConfig>>(r.config) : null), saved: Boolean(r), updatedBy: r?.updated_by ?? '', updatedAt: r ? new Date(r.updated_at as unknown as string).toISOString() : null };
}

const termSchema = z.object({ key: z.enum(['maxWarehouse', 'minWarehouse', 'warehouseStock', 'warehouseInTransit', 'shopInTransit', 'maxShop', 'shopStock', 'shopSales', 'prevMonthSales', 'onOrder']), sign: z.union([z.literal(1), z.literal(-1)]), on: z.boolean(), factor: z.number().min(0).max(100).optional(), days: z.number().int().min(1).max(90).optional() });

export const formulaSchema = z.object({
  stockWarehouses: z.array(z.string()).max(50).default([]), maxWarehouses: z.array(z.string()).max(50).default([]), shopWarehouses: z.record(z.string(), z.string()).default({}), excludeShops: z.array(z.string().max(64)).max(2000).default([]),
  terms: z.array(termSchema).max(20), shopGapMode: z.enum(['sum', 'positive']).default('sum'), roundBuy: z.enum(['none', 'up', 'nearest']).default('up'),
  skipSuffixes: z.array(z.string().trim().max(3)).max(20).default([]), windowDays: z.number().int().min(1).max(120).default(7), coverDays: z.number().positive().max(365).default(7),
  warehouseBufferPct: z.number().min(0).max(500).default(10), packThreshold: z.number().min(0).max(1).default(0.5), autoApprovePct: z.number().min(0).max(100).default(0),
});

export async function saveFormula(trx: Db, tenantId: string, actor: string, branchCode: string, cfg: z.infer<typeof formulaSchema>) {
  await treeOf(trx, tenantId, branchCode);
  const config = JSON.stringify(normalizeFormula(cfg as FormulaConfig));
  await trx.insertInto('order_formulas').values({ tenant_id: tenantId, branch_code: branchCode, config, updated_by: actor })
    .onConflict((oc) => oc.columns(['tenant_id', 'branch_code']).doUpdateSet({ config, updated_by: actor, updated_at: new Date() })).execute();
  return getFormula(trx, tenantId, branchCode);
}
