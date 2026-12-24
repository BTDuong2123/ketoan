/** Bảng giá và giá bán theo mặt hàng. */
import { sql } from 'kysely';
import type { Db } from '../../db/client.js';
import { Errors } from '../../core/errors.js';
import { writeAudit } from '../../core/audit.js';
import { num } from './product.service.js';
import { tombstone } from './catalog-types.js';

// ----------------------------------------------------------------------------------------------- bảng giá

/**
 * Lưới giá của một bảng giá: MỌI mặt hàng × đơn vị tính (kể cả ô chưa khai giá, để điền), kèm giá bảng giá công ty để so.
 */
export async function listPriceRows(trx: Db, tenantId: string, code: string) {
  const list = await trx.selectFrom('price_lists').select(['code', 'is_company']).where('tenant_id', '=', tenantId).where('code', '=', code).executeTakeFirst();
  if (!list) throw Errors.notFound(`bảng giá ${code}`);
  const company = await trx.selectFrom('price_lists').select('code').where('tenant_id', '=', tenantId).where('is_company', '=', true).executeTakeFirst();
  const r = await sql<{
    sku: string; name: string; group_code: string | null; is_main: boolean; is_active: boolean; no_sale: boolean;
    unit: string; ratio: string; is_default: boolean; price: string | null; is_default_unit: boolean | null; company_price: string | null;
  }>`
    SELECT u.sku, p.name, p.group_code, p.is_main, p.is_active, p.no_sale, u.unit, u.ratio, u.is_default,
           pp.price, pp.is_default_unit, cp.price AS company_price
      FROM product_units u
      JOIN products p ON p.tenant_id = u.tenant_id AND p.sku = u.sku
      LEFT JOIN product_prices pp ON pp.tenant_id = u.tenant_id AND pp.price_list_code = ${code} AND pp.sku = u.sku AND pp.unit = u.unit
      LEFT JOIN product_prices cp ON cp.tenant_id = u.tenant_id AND cp.price_list_code = ${company?.code ?? ''} AND cp.sku = u.sku AND cp.unit = u.unit
     WHERE u.tenant_id = ${tenantId}
     ORDER BY u.sku, u.ratio`.execute(trx);
  return {
    code: list.code, isCompany: list.is_company, companyCode: company?.code ?? null,
    rows: r.rows.map((x) => ({
      sku: x.sku, name: x.name, groupCode: x.group_code, isMain: x.is_main, isActive: x.is_active, noSale: x.no_sale,
      unit: x.unit, ratio: Number(x.ratio), isDefault: x.is_default,
      price: num(x.price), isDefaultUnit: Boolean(x.is_default_unit), companyPrice: num(x.company_price),
    })),
  };
}

/** Ghi nhiều ô giá của một bảng giá (price null = bỏ giá ô đó). Ô phải đúng đơn vị tính đang có của mặt hàng. */
export async function savePriceRows(trx: Db, tenantId: string, actor: string, code: string, rows: { sku: string; unit: string; price: number | null }[]) {
  const list = await trx.selectFrom('price_lists').select('code').where('tenant_id', '=', tenantId).where('code', '=', code).executeTakeFirst();
  if (!list) throw Errors.notFound(`bảng giá ${code}`);
  if (!rows.length) return { saved: 0, removed: 0 };
  const skus = [...new Set(rows.map((x) => x.sku))];
  const has = new Set((await trx.selectFrom('product_units').select(['sku', 'unit']).where('tenant_id', '=', tenantId).where('sku', 'in', skus).execute()).map((u) => `${u.sku}|${u.unit}`));
  const bad = rows.filter((x) => !has.has(`${x.sku}|${x.unit}`));
  if (bad.length) throw Errors.validation(`Đơn vị chưa có ở mặt hàng: ${bad.slice(0, 5).map((x) => `${x.sku}/${x.unit}`).join(', ')}${bad.length > 5 ? '…' : ''}`);
  const now = new Date();
  let saved = 0;
  const removed: string[] = [];
  for (const x of rows) {
    const where = (q: any) => q.where('tenant_id', '=', tenantId).where('price_list_code', '=', code).where('sku', '=', x.sku).where('unit', '=', x.unit);
    if (x.price === null) {
      // Ô có chọn ĐVT bán chính riêng của bảng giá thì giữ dòng, chỉ bỏ giá.
      const del = await where(trx.deleteFrom('product_prices')).where('is_default_unit', '=', false).returning('id').execute();
      if (del.length) removed.push(`${code}|${x.sku}|${x.unit}`);
      else await where(trx.updateTable('product_prices')).set({ price: null, updated_at: now }).execute();
      continue;
    }
    await trx.insertInto('product_prices').values({ tenant_id: tenantId, price_list_code: code, sku: x.sku, unit: x.unit, price: String(x.price), updated_at: now })
      .onConflict((oc) => oc.columns(['tenant_id', 'price_list_code', 'sku', 'unit']).doUpdateSet({ price: String(x.price), updated_at: now })).execute();
    saved++;
  }
  if (removed.length) await tombstone(trx, tenantId, 'price', removed);
  await writeAudit(trx, { tenantId, actor, action: 'catalog.price_list.prices', objectType: 'price_list', objectId: code, after: { saved, removed: removed.length, rows: rows.slice(0, 200) } });
  return { saved, removed: removed.length };
}

export async function listPriceLists(trx: Db, tenantId: string) {
  const [lists, branches, counts] = await Promise.all([
    trx.selectFrom('price_lists').selectAll().where('tenant_id', '=', tenantId).orderBy('is_company', 'desc').orderBy('code').execute(),
    trx.selectFrom('price_list_branches').selectAll().where('tenant_id', '=', tenantId).execute(),
    trx.selectFrom('product_prices').select(['price_list_code', (eb) => eb.fn.countAll<string>().as('n')]).where('tenant_id', '=', tenantId).where('price', 'is not', null).groupBy('price_list_code').execute(),
  ]);
  const n = new Map(counts.map((c) => [c.price_list_code, Number(c.n)]));
  return lists.map((l) => ({
    code: l.code, name: l.name, isCompany: l.is_company, isActive: l.is_active, note: l.note, updatedAt: l.updated_at,
    branchCodes: branches.filter((b) => b.price_list_code === l.code).map((b) => b.branch_code).sort(),
    pricedRows: n.get(l.code) ?? 0,
  }));
}

export async function savePriceList(trx: Db, tenantId: string, actor: string, code: string, b: { name: string; isCompany?: boolean; isActive?: boolean; note?: string }) {
  const values = { name: b.name, is_company: Boolean(b.isCompany), is_active: b.isActive ?? true, note: b.note ?? '', updated_at: new Date() };
  if (values.is_company) await trx.updateTable('price_lists').set({ is_company: false, updated_at: new Date() }).where('tenant_id', '=', tenantId).where('code', '!=', code).where('is_company', '=', true).execute();
  await trx.insertInto('price_lists').values({ tenant_id: tenantId, code, ...values }).onConflict((oc) => oc.columns(['tenant_id', 'code']).doUpdateSet(values)).execute();
  await writeAudit(trx, { tenantId, actor, action: 'catalog.price_list.save', objectType: 'price_list', objectId: code, after: b });
}

export async function deletePriceList(trx: Db, tenantId: string, actor: string, code: string) {
  const l = await trx.selectFrom('price_lists').selectAll().where('tenant_id', '=', tenantId).where('code', '=', code).executeTakeFirst();
  if (!l) throw Errors.notFound(`bảng giá ${code}`);
  if (l.is_company) throw Errors.conflict('Không xoá được bảng giá công ty: chọn bảng giá khác làm bảng giá công ty trước');
  const assigned = await trx.selectFrom('price_list_branches').select('branch_code').where('tenant_id', '=', tenantId).where('price_list_code', '=', code).limit(1).executeTakeFirst();
  if (assigned) throw Errors.conflict(`Bảng giá ${code} đang áp cho chi nhánh ${assigned.branch_code}: gỡ chi nhánh trước`);
  await trx.deleteFrom('product_prices').where('tenant_id', '=', tenantId).where('price_list_code', '=', code).execute();
  await trx.deleteFrom('price_lists').where('id', '=', l.id).execute();
  await tombstone(trx, tenantId, 'price_list', [code]);
  await writeAudit(trx, { tenantId, actor, action: 'catalog.price_list.delete', objectType: 'price_list', objectId: code, before: l });
}

/** Gán các chi nhánh cho bảng giá (chi nhánh đang ở bảng giá khác thì chuyển sang). */
export async function setPriceListBranches(trx: Db, tenantId: string, actor: string, code: string, branchCodes: string[]) {
  const l = await trx.selectFrom('price_lists').select('code').where('tenant_id', '=', tenantId).where('code', '=', code).executeTakeFirst();
  if (!l) throw Errors.notFound(`bảng giá ${code}`);
  const known = new Set((await trx.selectFrom('branches').select('code').where('tenant_id', '=', tenantId).execute()).map((b) => b.code));
  const bad = branchCodes.filter((c) => !known.has(c));
  if (bad.length) throw Errors.validation(`Chi nhánh chưa có: ${bad.join(', ')}`);
  const now = new Date();
  await trx.deleteFrom('price_list_branches').where('tenant_id', '=', tenantId).where('price_list_code', '=', code).where('branch_code', 'not in', branchCodes.length ? branchCodes : ['']).execute();
  for (const bc of branchCodes) {
    await trx.insertInto('price_list_branches').values({ tenant_id: tenantId, branch_code: bc, price_list_code: code, updated_at: now })
      .onConflict((oc) => oc.columns(['tenant_id', 'branch_code']).doUpdateSet({ price_list_code: code, updated_at: now })).execute();
  }
  await trx.updateTable('price_lists').set({ updated_at: now }).where('tenant_id', '=', tenantId).where('code', '=', code).execute();
  await writeAudit(trx, { tenantId, actor, action: 'catalog.price_list.branches', objectType: 'price_list', objectId: code, after: { branchCodes } });
}
