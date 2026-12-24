/** Mặt hàng: đọc, ghi, xoá, đơn vị tính. */
import { sql } from 'kysely';
import type { Db } from '../../db/client.js';
import { Errors } from '../../core/errors.js';
import { writeAudit } from '../../core/audit.js';
import { type ProductInput, type UnitInput, tombstone } from './catalog-types.js';

export type ProductRow = {
  sku: string; name: string; unit: string; note: string; group_code: string | null; industry_code: string | null; brand_code: string | null; type_code: string | null;
  posting_group_code: string | null; tax_out_code: string | null; tax_in_code: string | null; excise_rate: string | null; is_active: boolean;
  barcode: string; image_url: string; description: string; weight_kg: string | null; origin: string;
  is_main: boolean; is_under_24m: boolean; no_sale: boolean; export_adjust: boolean; is_kct: boolean; track_identifier: boolean; updated_at: Date; parent_sku: string | null;
};

export const num = (v: string | null | undefined) => (v === null || v === undefined ? null : Number(v));

export function productDto(p: ProductRow) {
  return {
    sku: p.sku, name: p.name, unit: p.unit, note: p.note,
    groupCode: p.group_code, industryCode: p.industry_code, brandCode: p.brand_code, typeCode: p.type_code,
    postingGroupCode: p.posting_group_code, taxOutCode: p.tax_out_code, taxInCode: p.tax_in_code, exciseRate: num(p.excise_rate), isActive: p.is_active,
    barcode: p.barcode, imageUrl: p.image_url, description: p.description, weightKg: num(p.weight_kg), origin: p.origin,
    isMain: p.is_main, isUnder24m: p.is_under_24m, noSale: p.no_sale, exportAdjust: p.export_adjust, isKct: p.is_kct, trackIdentifier: p.track_identifier,
    parentSku: p.parent_sku, updatedAt: p.updated_at,
  };
}

export const PRODUCT_COLS = [
  'sku', 'name', 'unit', 'note', 'group_code', 'industry_code', 'brand_code', 'type_code', 'posting_group_code', 'tax_out_code', 'tax_in_code', 'excise_rate',
  'is_active', 'barcode', 'image_url', 'description', 'weight_kg', 'origin', 'is_main', 'is_under_24m', 'no_sale', 'export_adjust', 'is_kct', 'track_identifier', 'updated_at', 'parent_sku',
] as const;

/** Mã VAT ra mang nghĩa "không chịu thuế GTGT" — cờ is_kct suy từ mã VAT ra, không khai riêng. */
const KCT_OUT_CODES = new Set(['KCT', 'R00K']);

/** Trường của ProductInput → cột products (chỉ trường có gửi). */
function productPatch(b: ProductInput): Record<string, unknown> {
  const map: [keyof ProductInput, string, (v: unknown) => unknown][] = [
    ['name', 'name', (v) => v], ['unit', 'unit', (v) => v], ['note', 'note', (v) => v],
    ['groupCode', 'group_code', (v) => v || null], ['industryCode', 'industry_code', (v) => v || null], ['brandCode', 'brand_code', (v) => v || null], ['typeCode', 'type_code', (v) => v || null],
    ['postingGroupCode', 'posting_group_code', (v) => v || null], ['taxOutCode', 'tax_out_code', (v) => v || null], ['taxInCode', 'tax_in_code', (v) => v || null],
    ['exciseRate', 'excise_rate', (v) => (v === null || v === undefined ? null : v)], ['isActive', 'is_active', (v) => v],
    ['barcode', 'barcode', (v) => v ?? ''], ['imageUrl', 'image_url', (v) => v ?? ''], ['description', 'description', (v) => v ?? ''],
    ['weightKg', 'weight_kg', (v) => (v === null || v === undefined ? null : v)], ['origin', 'origin', (v) => v ?? ''],
    ['isMain', 'is_main', (v) => v], ['isUnder24m', 'is_under_24m', (v) => v], ['noSale', 'no_sale', (v) => v], ['exportAdjust', 'export_adjust', (v) => v],
    ['isKct', 'is_kct', (v) => v], ['trackIdentifier', 'track_identifier', (v) => v], ['parentSku', 'parent_sku', (v) => (typeof v === 'string' && v.trim() ? v.trim() : null)],
  ];
  const out: Record<string, unknown> = {};
  for (const [k, col, f] of map) if (b[k] !== undefined) out[col] = f(b[k]);
  if (b.taxOutCode !== undefined) out.is_kct = KCT_OUT_CODES.has(String(b.taxOutCode ?? ''));
  return out;
}

/** Kiểm tra bộ đơn vị tính: đúng một đơn vị tỉ lệ 1, tối đa một đơn vị bán chính, không trùng tên. */
export function checkUnits(units: UnitInput[]): string | null {
  if (!units.length) return 'Mặt hàng phải có ít nhất một đơn vị tính (đơn vị nhỏ nhất, tỉ lệ 1)';
  const names = new Set<string>();
  for (const u of units) {
    const n = u.unit.trim().toLowerCase();
    if (!n) return 'Tên đơn vị tính không được để trống';
    if (names.has(n)) return `Đơn vị tính "${u.unit}" bị trùng`;
    names.add(n);
    if (!(u.ratio > 0)) return `Tỉ lệ của đơn vị "${u.unit}" phải lớn hơn 0`;
  }
  const base = units.filter((u) => Number(u.ratio) === 1);
  if (base.length !== 1) return base.length ? `Chỉ được một đơn vị tỉ lệ 1 (đang có: ${base.map((u) => u.unit).join(', ')})` : 'Phải có một đơn vị tỉ lệ 1 (đơn vị nhỏ nhất)';
  if (units.filter((u) => u.isDefault).length > 1) return 'Chỉ được một đơn vị bán chính';
  if (units.filter((u) => u.isPurchaseDefault).length > 1) return 'Chỉ được một đơn vị mua mặc định';
  return null;
}

// ----------------------------------------------------------------------------------------------- họ mã (mã cha – mã con)

/** Mã cha gợi ý theo mã: mã 9 số + đuôi (trừ T có tem) mà mã gốc có trong danh mục và chưa là mã con. */
export async function suggestParent(trx: Db, tenantId: string, sku: string): Promise<string | null> {
  const m = /^(\d{9})([A-Z]{1,3})$/.exec(sku.trim().toUpperCase());
  if (!m || m[2] === 'T') return null;
  const p = await trx.selectFrom('products').select('parent_sku').where('tenant_id', '=', tenantId).where('sku', '=', m[1]!).executeTakeFirst();
  return p && !p.parent_sku ? m[1]! : null;
}

/**
 * Công cụ "Quét cha – con theo mã": gán mã cha cho các mã có đuôi (trừ T) mà mã gốc có trong danh mục. Mặc định chỉ điền mã chưa có
 * mã cha (giữ mã cha đã chỉnh tay); overwrite = quét lại cả mã đã có mã cha theo mã.
 */
export async function scanParents(trx: Db, tenantId: string, opts: { overwrite?: boolean } = {}): Promise<{ updated: number; families: number; children: number }> {
  const r = await sql<{ n: string }>`
    WITH c AS (
      UPDATE products c SET parent_sku = left(c.sku, 9), updated_at = now()
       WHERE c.tenant_id = ${tenantId} AND c.sku ~ '^[0-9]{9}[A-Z]{1,3}$' AND substring(c.sku FROM 10) <> 'T'
         AND NOT c.parent_manual AND (${opts.overwrite ?? false} OR c.parent_sku IS NULL) AND c.parent_sku IS DISTINCT FROM left(c.sku, 9)
         AND EXISTS (SELECT 1 FROM products p WHERE p.tenant_id = c.tenant_id AND p.sku = left(c.sku, 9) AND p.parent_sku IS NULL)
      RETURNING 1)
    SELECT COUNT(*)::text AS n FROM c`.execute(trx);
  const stat = await trx.selectFrom('products').select([sql<string>`COUNT(DISTINCT parent_sku)`.as('f'), sql<string>`COUNT(*)`.as('c')]).where('tenant_id', '=', tenantId).where('parent_sku', 'is not', null).executeTakeFirst();
  return { updated: Number(r.rows[0]?.n ?? 0), families: Number(stat?.f ?? 0), children: Number(stat?.c ?? 0) };
}

// ----------------------------------------------------------------------------------------------- một mặt hàng

export async function getProduct(trx: Db, tenantId: string, sku: string) {
  const p = await trx.selectFrom('products').select([...PRODUCT_COLS]).where('tenant_id', '=', tenantId).where('sku', '=', sku).executeTakeFirst();
  if (!p) throw Errors.notFound(`mặt hàng ${sku}`);
  const [units, prices] = await Promise.all([
    trx.selectFrom('product_units').selectAll().where('tenant_id', '=', tenantId).where('sku', '=', sku).orderBy('ratio').orderBy('unit').execute(),
    trx.selectFrom('product_prices').selectAll().where('tenant_id', '=', tenantId).where('sku', '=', sku).execute(),
  ]);
  return {
    ...productDto(p as ProductRow),
    units: units.map((u) => ({ unit: u.unit, ratio: Number(u.ratio), isDefault: u.is_default, isPurchaseDefault: u.is_purchase_default, weightKg: num(u.weight_kg), note: u.note })),
    prices: prices.map((r) => ({ priceListCode: r.price_list_code, unit: r.unit, price: num(r.price), isDefaultUnit: r.is_default_unit, note: r.note })),
  };
}

/**
 * Lưu trọn một mặt hàng. units gửi kèm = THAY cả bộ đơn vị tính; prices gửi kèm = ghi các ô giá gửi lên (price null =
 * xoá ô giá đó). Dòng giá của đơn vị không còn trong bộ đơn vị tính bị xoá theo.
 */
export async function saveProduct(trx: Db, tenantId: string, actor: string, sku: string, b: ProductInput, opts: { isNew?: boolean; source?: string; quiet?: boolean } = {}) {
  const exists = await trx.selectFrom('products').select('id').where('tenant_id', '=', tenantId).where('sku', '=', sku).executeTakeFirst();
  if (opts.isNew && exists) throw Errors.conflict(`Mã hàng ${sku} đã có`);
  if (b.units) {
    // Tên ĐVT theo đúng cách viết trong danh mục ĐVT ("hộp" → "Hộp"); tên mới giữ nguyên, CSDL tự thêm vào danh mục.
    const known = new Map((await trx.selectFrom('unit_names').select('name').where('tenant_id', '=', tenantId).execute()).map((r) => [r.name.toLowerCase(), r.name]));
    b = { ...b, units: b.units.map((u) => { const n = u.unit.replace(/\s+/g, ' ').trim(); return { ...u, unit: known.get(n.toLowerCase()) ?? n }; }) };
    if (b.prices) b = { ...b, prices: b.prices.map((pr) => ({ ...pr, unit: b.units!.find((u) => u.unit.toLowerCase() === pr.unit.trim().toLowerCase())?.unit ?? pr.unit })) };
    const err = checkUnits(b.units!);
    if (err) throw Errors.validation(err);
  }
  for (const [kind, v] of [['group', b.groupCode], ['industry', b.industryCode], ['brand', b.brandCode], ['type', b.typeCode]] as const) {
    if (!v) continue;
    const found = await trx.selectFrom('item_classes').select('code').where('tenant_id', '=', tenantId).where('kind', '=', kind).where('code', '=', v).executeTakeFirst();
    if (!found) throw Errors.validation(`Mã phân loại ${v} chưa có trong danh mục`);
  }
  // Mã hàng cha (họ mã 1 cấp): tạo mới không gửi → gợi ý theo mã; gửi → kiểm mã cha có thật, không phải chính nó, không có mã cha
  // (chỉ 1 cấp), và mã này không đang là cha của mã khác.
  if (b.parentSku === undefined && !exists) b = { ...b, parentSku: await suggestParent(trx, tenantId, sku) };
  if (b.parentSku) {
    const ps = b.parentSku.trim();
    if (ps === sku) throw Errors.validation('Mã hàng cha không được là chính mã này');
    const par = await trx.selectFrom('products').select(['sku', 'parent_sku']).where('tenant_id', '=', tenantId).where('sku', '=', ps).executeTakeFirst();
    if (!par) throw Errors.validation(`Mã hàng cha ${ps} chưa có trong danh mục`);
    if (par.parent_sku) throw Errors.validation(`${ps} đang là mã con của ${par.parent_sku} — họ mã chỉ 1 cấp, chọn mã cha ${par.parent_sku}`);
    const kids = exists ? await trx.selectFrom('products').select('sku').where('tenant_id', '=', tenantId).where('parent_sku', '=', sku).limit(3).execute() : [];
    if (kids.length) throw Errors.validation(`${sku} đang là mã cha của ${kids.map((k) => k.sku).join(', ')} — họ mã chỉ 1 cấp`);
  }
  const now = new Date();
  const patch: Record<string, unknown> = { ...productPatch(b), updated_at: now };
  // Gửi mã cha khác mã gợi ý theo mã (gồm cả bỏ cha) = chỉnh tay → quét cha – con theo mã không gán lại.
  if (b.parentSku !== undefined) patch.parent_manual = (b.parentSku?.trim() || null) !== (await suggestParent(trx, tenantId, sku));
  // Đơn vị nhỏ nhất (tỉ lệ 1) là ĐVT của mặt hàng.
  if (b.units) patch.unit = b.units.find((u) => Number(u.ratio) === 1)!.unit.trim();
  if (!exists) {
    await trx.insertInto('products').values({ tenant_id: tenantId, sku, name: b.name ?? '', unit: (patch.unit as string) ?? b.unit ?? '', source_system: opts.source ?? 'manual' }).execute();
  }
  await trx.updateTable('products').set(patch).where('tenant_id', '=', tenantId).where('sku', '=', sku).execute();
  // Hàng KCT (thuế bán ra KCT / R00K) chưa khai thuế mua vào → V13K (không chịu thuế đầu vào), không để phiếu mua tự lấy 8%.
  await trx.updateTable('products').set({ tax_in_code: 'V13K' }).where('tenant_id', '=', tenantId).where('sku', '=', sku).where('tax_in_code', 'is', null).where('tax_out_code', 'in', [...KCT_OUT_CODES]).execute();

  if (b.units) {
    const keep = b.units.map((u) => u.unit.trim());
    const gone = await trx.selectFrom('product_units').select('unit').where('tenant_id', '=', tenantId).where('sku', '=', sku).where('unit', 'not in', keep).execute();
    if (gone.length) {
      await trx.deleteFrom('product_units').where('tenant_id', '=', tenantId).where('sku', '=', sku).where('unit', 'not in', keep).execute();
      const dropped = await trx.deleteFrom('product_prices').where('tenant_id', '=', tenantId).where('sku', '=', sku).where('unit', 'not in', keep)
        .returning(['price_list_code', 'unit']).execute();
      await tombstone(trx, tenantId, 'unit', gone.map((g) => `${sku}|${g.unit}`));
      await tombstone(trx, tenantId, 'price', dropped.map((d) => `${d.price_list_code}|${sku}|${d.unit}`));
    }
    for (const u of b.units) {
      const values = { ratio: String(u.ratio), is_default: Boolean(u.isDefault), is_purchase_default: Boolean(u.isPurchaseDefault), weight_kg: u.weightKg === null || u.weightKg === undefined ? null : String(u.weightKg), note: u.note ?? '', updated_at: now };
      await trx.insertInto('product_units').values({ tenant_id: tenantId, sku, unit: u.unit.trim(), ...values })
        .onConflict((oc) => oc.columns(['tenant_id', 'sku', 'unit']).doUpdateSet(values)).execute();
    }
  }

  if (b.prices?.length) {
    const lists = new Set((await trx.selectFrom('price_lists').select('code').where('tenant_id', '=', tenantId).execute()).map((l) => l.code));
    const units = new Set((await trx.selectFrom('product_units').select('unit').where('tenant_id', '=', tenantId).where('sku', '=', sku).execute()).map((u) => u.unit));
    for (const pr of b.prices) {
      if (!lists.has(pr.priceListCode)) throw Errors.validation(`Bảng giá ${pr.priceListCode} chưa có`);
      if (!units.has(pr.unit)) throw Errors.validation(`Đơn vị "${pr.unit}" chưa có trong đơn vị tính của mặt hàng`);
    }
    for (const pr of b.prices) {
      const where = (q: any) => q.where('tenant_id', '=', tenantId).where('price_list_code', '=', pr.priceListCode).where('sku', '=', sku).where('unit', '=', pr.unit);
      if ((pr.price === null || pr.price === undefined) && !pr.isDefaultUnit) {
        const del = await where(trx.deleteFrom('product_prices')).returning('id').execute();
        if (del.length) await tombstone(trx, tenantId, 'price', [`${pr.priceListCode}|${sku}|${pr.unit}`]);
        continue;
      }
      const values = { price: pr.price === null || pr.price === undefined ? null : String(pr.price), is_default_unit: Boolean(pr.isDefaultUnit), note: pr.note ?? '', updated_at: now };
      await trx.insertInto('product_prices').values({ tenant_id: tenantId, price_list_code: pr.priceListCode, sku, unit: pr.unit, ...values })
        .onConflict((oc) => oc.columns(['tenant_id', 'price_list_code', 'sku', 'unit']).doUpdateSet(values)).execute();
    }
  }
  if (opts.quiet) return null; // nạp hàng loạt: không ghi nhật ký từng mặt hàng, không đọc lại
  await writeAudit(trx, { tenantId, actor, action: exists ? 'catalog.product.save' : 'catalog.product.create', objectType: 'product', objectId: sku, after: b });
  return getProduct(trx, tenantId, sku);
}

/** Xoá mặt hàng chưa có nhập xuất (kèm đơn vị tính, giá) và báo hệ thống bán hàng xoá theo. */
export async function deleteProduct(trx: Db, tenantId: string, actor: string, sku: string) {
  const before = await trx.selectFrom('products').selectAll().where('tenant_id', '=', tenantId).where('sku', '=', sku).executeTakeFirst();
  if (!before) throw Errors.notFound(`mặt hàng ${sku}`);
  const used = await trx.selectFrom('inventory_movements').select('sku').where('tenant_id', '=', tenantId).where('sku', '=', sku).limit(1).executeTakeFirst();
  if (used) throw Errors.conflict(`Mặt hàng ${sku} đã có nhập xuất: bỏ tích "Theo dõi" để ngừng`);
  await trx.deleteFrom('product_prices').where('tenant_id', '=', tenantId).where('sku', '=', sku).execute();
  await trx.deleteFrom('product_units').where('tenant_id', '=', tenantId).where('sku', '=', sku).execute();
  await trx.deleteFrom('products').where('id', '=', before.id).execute();
  await tombstone(trx, tenantId, 'product', [sku]);
  await writeAudit(trx, { tenantId, actor, action: 'product.delete', objectType: 'product', objectId: sku, before });
}

/** Mã hàng đã có chưa (ô nhập mã khi thêm mặt hàng). */
export async function skuExists(trx: Db, tenantId: string, sku: string) {
  const r = await sql<{ n: number }>`SELECT 1 AS n FROM products WHERE tenant_id = ${tenantId} AND sku = ${sku} LIMIT 1`.execute(trx);
  return r.rows.length > 0;
}
