/** Luồng danh mục cho phần mềm khác đọc theo con trỏ thay đổi. */
import type { Db } from '../../db/client.js';
import { listPriceLists } from './price.service.js';
import { PRODUCT_COLS, productDto, type ProductRow, num } from './product.service.js';

// ----------------------------------------------------------------------------------------------- luồng thay đổi

/** Con trỏ luồng: thời điểm + id cuối đã đọc (cùng thời điểm thì so id). Dạng "<ISO>|<id>". */
export interface Cursor { at: string; id: string }

export const parseCursor = (s?: string): Cursor => {
  const [at, id] = (s ?? '').split('|');
  return { at: at && !Number.isNaN(Date.parse(at)) ? at : '1970-01-01T00:00:00Z', id: id && /^\d+$/.test(id) ? id : '0' };
};

const cursorOf = (at: Date | string, id: string) => `${new Date(at).toISOString()}|${id}`;

/** Nhóm hàng (đủ cây), bảng giá, gán bảng giá – chi nhánh, mục đã xoá từ một thời điểm. Gọn, trả hết mỗi lần. */
export async function feedMeta(trx: Db, tenantId: string, since?: string) {
  const at = parseCursor(since).at;
  const [groups, lists, branches, tomb] = await Promise.all([
    trx.selectFrom('item_classes').select(['code', 'name', 'parent_code', 'sku_code', 'is_active', 'updated_at']).where('tenant_id', '=', tenantId).where('kind', '=', 'group').orderBy('code').execute(),
    listPriceLists(trx, tenantId),
    trx.selectFrom('price_list_branches').select(['branch_code', 'price_list_code']).where('tenant_id', '=', tenantId).execute(),
    trx.selectFrom('catalog_tombstones').select(['entity', 'key', 'deleted_at']).where('tenant_id', '=', tenantId).where('deleted_at', '>', new Date(at)).orderBy('deleted_at').execute(),
  ]);
  return {
    serverTime: new Date().toISOString(),
    groups: groups.map((g) => ({ code: g.code, name: g.name, parentCode: g.parent_code, skuCode: g.sku_code, isActive: g.is_active })),
    priceLists: lists.map(({ branchCodes: _b, pricedRows: _n, ...l }) => l),
    branches: branches.map((b) => ({ branchCode: b.branch_code, priceListCode: b.price_list_code })),
    tombstones: tomb.map((t) => ({ entity: t.entity, key: t.key, deletedAt: t.deleted_at })),
  };
}

/** Mặt hàng đổi sau con trỏ (kèm trọn bộ đơn vị tính, thuế suất ra). limit dòng mỗi lượt, next = con trỏ lượt sau. */
export async function feedProducts(trx: Db, tenantId: string, after?: string, limit = 1000) {
  const c = parseCursor(after);
  const rows = await trx.selectFrom('products as p')
    .leftJoin('tax_codes as t', (j) => j.onRef('t.tenant_id', '=', 'p.tenant_id').onRef('t.code', '=', 'p.tax_out_code'))
    .select(['p.id', ...PRODUCT_COLS.map((k) => `p.${k}` as const), 't.rate as tax_rate'])
    .where('p.tenant_id', '=', tenantId)
    .where((eb) => eb.or([eb('p.updated_at', '>', new Date(c.at)), eb.and([eb('p.updated_at', '=', new Date(c.at)), eb('p.id', '>', c.id)])]))
    .orderBy('p.updated_at').orderBy('p.id').limit(limit).execute();
  const skus = rows.map((r) => r.sku);
  const units = skus.length ? await trx.selectFrom('product_units').selectAll().where('tenant_id', '=', tenantId).where('sku', 'in', skus).orderBy('ratio').execute() : [];
  const bySku = new Map<string, typeof units>();
  for (const u of units) bySku.set(u.sku, [...(bySku.get(u.sku) ?? []), u]);
  const last = rows[rows.length - 1];
  return {
    items: rows.map((r) => ({
      ...productDto(r as unknown as ProductRow),
      taxRate: r.tax_rate === null || r.tax_rate === undefined ? null : Number(r.tax_rate),
      units: (bySku.get(r.sku) ?? []).map((u) => ({ unit: u.unit, ratio: Number(u.ratio), isDefault: u.is_default, weightKg: num(u.weight_kg), note: u.note })),
    })),
    next: last ? cursorOf(last.updated_at, last.id) : after ?? cursorOf(c.at, c.id),
    more: rows.length === limit,
  };
}

/** Dòng giá đổi sau con trỏ. */
export async function feedPrices(trx: Db, tenantId: string, after?: string, limit = 5000) {
  const c = parseCursor(after);
  const rows = await trx.selectFrom('product_prices').selectAll()
    .where('tenant_id', '=', tenantId)
    .where((eb) => eb.or([eb('updated_at', '>', new Date(c.at)), eb.and([eb('updated_at', '=', new Date(c.at)), eb('id', '>', c.id)])]))
    .orderBy('updated_at').orderBy('id').limit(limit).execute();
  const last = rows[rows.length - 1];
  return {
    items: rows.map((r) => ({ priceListCode: r.price_list_code, sku: r.sku, unit: r.unit, price: num(r.price), isDefaultUnit: r.is_default_unit, note: r.note })),
    next: last ? cursorOf(last.updated_at, last.id) : after ?? cursorOf(c.at, c.id),
    more: rows.length === limit,
  };
}
