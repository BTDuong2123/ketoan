/** Nhập danh mục mặt hàng, giá theo lô. */
import type { Db } from '../../db/client.js';
import { writeAudit } from '../../core/audit.js';
import type { ProductInput, PriceInput } from './catalog-types.js';
import { savePriceList } from './price.service.js';
import { checkUnits, saveProduct } from './product.service.js';

// ----------------------------------------------------------------------------------------------- nạp dữ liệu ban đầu

export interface ImportInput {
  products?: (ProductInput & { sku: string })[];
  priceLists?: { code: string; name: string; isCompany?: boolean; isActive?: boolean; note?: string }[];
  branches?: { branchCode: string; priceListCode: string }[];
  prices?: (PriceInput & { sku: string })[];
  groupSkuCodes?: { code: string; skuCode: string }[];
}

/**
 * Nạp dữ liệu từ hệ thống bán hàng (lần chuyển sang khai ở phần mềm kế toán). Ghi đè theo khoá; mặt hàng chưa có thì
 * thêm. Bỏ qua (không lỗi) mã phân loại / đơn vị / bảng giá / chi nhánh chưa có — trả danh sách bỏ qua để xem lại.
 */
export async function importCatalog(trx: Db, tenantId: string, actor: string, b: ImportInput) {
  const skipped: string[] = [];
  const now = new Date();
  for (const l of b.priceLists ?? []) await savePriceList(trx, tenantId, actor, l.code, l);
  for (const g of b.groupSkuCodes ?? []) {
    await trx.updateTable('item_classes').set({ sku_code: g.skuCode, updated_at: now }).where('tenant_id', '=', tenantId).where('kind', '=', 'group').where('code', '=', g.code).execute();
  }
  const groups = new Set((await trx.selectFrom('item_classes').select('code').where('tenant_id', '=', tenantId).where('kind', '=', 'group').execute()).map((g) => g.code));
  for (const p of b.products ?? []) {
    if (p.groupCode && !groups.has(p.groupCode)) { skipped.push(`${p.sku}: nhóm hàng ${p.groupCode} chưa có — bỏ nhóm`); p.groupCode = null; }
    p.industryCode = undefined; p.brandCode = undefined; p.typeCode = undefined; // giữ phân loại đang có ở phần mềm kế toán
    if (p.units && checkUnits(p.units)) {
      skipped.push(`${p.sku}: ${checkUnits(p.units)} — bỏ đơn vị tính`);
      p.units = undefined;
    }
    const { prices: _ignored, ...rest } = p;
    await saveProduct(trx, tenantId, actor, p.sku, rest, { source: 'import', quiet: true });
  }
  if (b.prices?.length) {
    const lists = new Set((await trx.selectFrom('price_lists').select('code').where('tenant_id', '=', tenantId).execute()).map((l) => l.code));
    const units = await trx.selectFrom('product_units').select(['sku', 'unit']).where('tenant_id', '=', tenantId).where('sku', 'in', [...new Set(b.prices.map((x) => x.sku))]).execute();
    const has = new Set(units.map((u) => `${u.sku}|${u.unit}`));
    for (const pr of b.prices) {
      if (!lists.has(pr.priceListCode) || !has.has(`${pr.sku}|${pr.unit}`)) { skipped.push(`giá ${pr.priceListCode}/${pr.sku}/${pr.unit}: thiếu bảng giá hoặc đơn vị`); continue; }
      const values = { price: pr.price === null || pr.price === undefined ? null : String(pr.price), is_default_unit: Boolean(pr.isDefaultUnit), note: pr.note ?? '', updated_at: now };
      await trx.insertInto('product_prices').values({ tenant_id: tenantId, price_list_code: pr.priceListCode, sku: pr.sku, unit: pr.unit, ...values })
        .onConflict((oc) => oc.columns(['tenant_id', 'price_list_code', 'sku', 'unit']).doUpdateSet(values)).execute();
    }
  }
  if (b.branches?.length) {
    const known = new Set((await trx.selectFrom('branches').select('code').where('tenant_id', '=', tenantId).execute()).map((x) => x.code));
    for (const a of b.branches) {
      if (!known.has(a.branchCode)) { skipped.push(`chi nhánh ${a.branchCode} chưa có`); continue; }
      await trx.insertInto('price_list_branches').values({ tenant_id: tenantId, branch_code: a.branchCode, price_list_code: a.priceListCode, updated_at: now })
        .onConflict((oc) => oc.columns(['tenant_id', 'branch_code']).doUpdateSet({ price_list_code: a.priceListCode, updated_at: now })).execute();
    }
  }
  await writeAudit(trx, { tenantId, actor, action: 'catalog.import', objectType: 'catalog', objectId: `${b.products?.length ?? 0} mặt hàng`, after: { products: b.products?.length ?? 0, prices: b.prices?.length ?? 0, priceLists: b.priceLists?.length ?? 0, branches: b.branches?.length ?? 0 } });
  return {
    products: b.products?.length ?? 0, prices: b.prices?.length ?? 0, priceLists: b.priceLists?.length ?? 0, branches: b.branches?.length ?? 0,
    skipped: skipped.slice(0, 200), skippedCount: skipped.length,
  };
}
