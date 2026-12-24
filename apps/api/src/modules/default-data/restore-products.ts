/** Quay về dữ liệu gốc: nhóm hạch toán, phân loại, mặt hàng. */
import { sql } from 'kysely';
import type { Db } from '../../db/client.js';
import { type RestoreResult, empty, dropExtras } from './restore-common.js';
import { readSeed, type SeedItem } from './seed-files.js';

/* ------------------------------------------------------------------ nhóm hạch toán + mặt hàng */
interface SeedGroup { code: string; name: string; inventory_account: string; cogs_account: string; revenue_account: string; discount_account: string | null; sales_return_account: string; is_default: boolean }

export async function restoreGroups(trx: Db, tenantId: string): Promise<RestoreResult> {
  const res = empty();
  const groups = readSeed<SeedGroup>('nhom-hach-toan.jsonl').rows;
  const have = new Set((await trx.selectFrom('product_posting_groups').select('code').where('tenant_id', '=', tenantId).execute()).map((g) => g.code));
  await trx.updateTable('product_posting_groups').set({ is_default: false }).where('tenant_id', '=', tenantId).execute();
  const accounts = new Set((await trx.selectFrom('accounts').select('code').where('tenant_id', '=', tenantId).execute()).map((a) => a.code));
  for (const g of groups) {
    const lack = [g.inventory_account, g.cogs_account, g.revenue_account, g.discount_account, g.sales_return_account].filter((a): a is string => Boolean(a) && !accounts.has(a!));
    if (lack.length) { res.warnings.push(`Bỏ qua nhóm ${g.code}: tài khoản ${lack.join(', ')} chưa có trong hệ thống tài khoản`); continue; }
    const values = { name: g.name, inventory_account: g.inventory_account, cogs_account: g.cogs_account, revenue_account: g.revenue_account, discount_account: g.discount_account, sales_return_account: g.sales_return_account, is_default: g.is_default };
    if (have.has(g.code)) { await trx.updateTable('product_posting_groups').set(values).where('tenant_id', '=', tenantId).where('code', '=', g.code).execute(); res.updated++; }
    else { await trx.insertInto('product_posting_groups').values({ tenant_id: tenantId, code: g.code, ...values }).execute(); res.added++; }
  }
  // Mặt hàng đã có trong phần mềm: nhóm hạch toán, loại thuế theo tệp. Ghi theo lô qua bảng tạm từ JSON.
  const items = readSeed<SeedItem>('mat-hang-tai-khoan.jsonl').rows;
  const taxes = new Set((await trx.selectFrom('tax_codes').select('code').where('tenant_id', '=', tenantId).execute()).map((t) => t.code));
  let changed = 0;
  for (let i = 0; i < items.length; i += 2000) {
    const chunk = items.slice(i, i + 2000).map((x) => ({ sku: x.sku, g: x.posting_group, o: x.tax_out && taxes.has(x.tax_out) ? x.tax_out : null, n: x.tax_in && taxes.has(x.tax_in) ? x.tax_in : null, nt: x.note ?? '', ex: x.excise_rate ?? null }));
    const r = await sql`
      UPDATE products p SET posting_group_code = COALESCE(x.g, p.posting_group_code), tax_out_code = COALESCE(x.o, p.tax_out_code), tax_in_code = COALESCE(x.n, p.tax_in_code),
             note = x.nt, excise_rate = x.ex, updated_at = now()
        FROM jsonb_to_recordset(${JSON.stringify(chunk)}::jsonb) AS x(sku text, g text, o text, n text, nt text, ex numeric)
       WHERE p.tenant_id = ${tenantId} AND p.sku = x.sku
         AND (p.posting_group_code IS DISTINCT FROM COALESCE(x.g, p.posting_group_code) OR p.tax_out_code IS DISTINCT FROM COALESCE(x.o, p.tax_out_code) OR p.tax_in_code IS DISTINCT FROM COALESCE(x.n, p.tax_in_code)
              OR p.note IS DISTINCT FROM x.nt OR p.excise_rate IS DISTINCT FROM x.ex)`.execute(trx);
    changed += Number(r.numAffectedRows ?? 0);
  }
  if (changed) res.warnings.push(`Đã đặt lại nhóm hạch toán, loại thuế, ghi chú, thuế TTĐB cho ${changed} mặt hàng theo tệp gốc`);
  // Nhóm người dùng tự thêm: không còn mặt hàng nào dùng thì xoá.
  const keep = new Set(groups.map((g) => g.code));
  for (const c of [...have].filter((c) => !keep.has(c))) {
    const used = await trx.selectFrom('products').select('sku').where('tenant_id', '=', tenantId).where('posting_group_code', '=', c).executeTakeFirst();
    if (used) res.warnings.push(`Giữ nhóm ${c} vì còn mặt hàng dùng (không có trong tệp gốc)`);
    else { await trx.deleteFrom('product_posting_groups').where('tenant_id', '=', tenantId).where('code', '=', c).execute(); res.removed++; }
  }
  return res;
}

/* ------------------------------------------------------------------ mặt hàng, phân loại hàng hoá */
interface SeedClass { kind: string; code: string; name: string; parent_code: string | null; is_active: boolean }

export async function restoreItemClasses(trx: Db, tenantId: string): Promise<RestoreResult> {
  const res = empty();
  const rows = readSeed<SeedClass>('phan-loai-hang.jsonl').rows;
  const have = new Map((await trx.selectFrom('item_classes').select(['kind', 'code', 'name', 'parent_code', 'is_active']).where('tenant_id', '=', tenantId).execute()).map((c) => [`${c.kind}|${c.code}`, c]));
  for (let i = 0; i < rows.length; i += 1000) {
    const chunk = rows.slice(i, i + 1000);
    const r = await sql<{ inserted: boolean }>`
      INSERT INTO item_classes (tenant_id, kind, code, name, parent_code, is_active)
      SELECT ${tenantId}, x.kind, x.code, x.name, x.parent_code, x.is_active FROM jsonb_to_recordset(${JSON.stringify(chunk)}::jsonb) AS x(kind text, code text, name text, parent_code text, is_active boolean)
      ON CONFLICT (tenant_id, kind, code) DO UPDATE SET name = EXCLUDED.name, parent_code = EXCLUDED.parent_code, is_active = EXCLUDED.is_active
       WHERE item_classes.name IS DISTINCT FROM EXCLUDED.name OR item_classes.parent_code IS DISTINCT FROM EXCLUDED.parent_code OR item_classes.is_active IS DISTINCT FROM EXCLUDED.is_active
      RETURNING (xmax = 0) AS inserted`.execute(trx);
    for (const x of r.rows) if (x.inserted) res.added++; else res.updated++;
  }
  const keep = new Set(rows.map((r) => `${r.kind}|${r.code}`));
  const extra = [...have.keys()].filter((k) => !keep.has(k));
  const COL: Record<string, string> = { brand: 'brand_code', industry: 'industry_code', group: 'group_code', type: 'type_code' };
  await dropExtras(res, extra, (k) => have.get(k)!.is_active, async () => {
    const used = new Set<string>();
    for (const k of extra) {
      const [kind, code] = k.split('|') as [string, string];
      const p = await trx.selectFrom('products').select('sku').where('tenant_id', '=', tenantId).where(sql.ref(COL[kind]!), '=', code).executeTakeFirst();
      const child = await trx.selectFrom('item_classes').select('code').where('tenant_id', '=', tenantId).where('kind', '=', kind).where('parent_code', '=', code).executeTakeFirst();
      if (p || child) used.add(k);
    }
    return used;
  }, (k) => trx.updateTable('item_classes').set({ is_active: false }).where('tenant_id', '=', tenantId).where('kind', '=', k.split('|')[0]!).where('code', '=', k.split('|')[1]!).execute(),
  (k) => trx.deleteFrom('item_classes').where('tenant_id', '=', tenantId).where('kind', '=', k.split('|')[0]!).where('code', '=', k.split('|')[1]!).execute());
  return res;
}

/** Danh mục mặt hàng: thêm / cập nhật mọi mặt hàng của tệp gốc (tên, đơn vị tính, nhóm hạch toán, thuế, phân loại). Không xoá mặt hàng khác. */
export async function restoreProducts(trx: Db, tenantId: string): Promise<RestoreResult> {
  const res = empty();
  const items = readSeed<SeedItem & { group_code: string | null; industry_code: string | null; brand_code: string | null; note?: string; excise_rate?: number | null }>('mat-hang-tai-khoan.jsonl').rows;
  const groups = new Set((await trx.selectFrom('product_posting_groups').select('code').where('tenant_id', '=', tenantId).execute()).map((g) => g.code));
  const taxes = new Set((await trx.selectFrom('tax_codes').select('code').where('tenant_id', '=', tenantId).execute()).map((x) => x.code));
  let noGroup = 0;
  for (let i = 0; i < items.length; i += 2000) {
    const chunk = items.slice(i, i + 2000).map((x) => {
      const g = x.posting_group && groups.has(x.posting_group) ? x.posting_group : null;
      if (x.posting_group && !g) noGroup++;
      return { sku: x.sku, name: x.name, unit: x.unit, g, o: x.tax_out && taxes.has(x.tax_out) ? x.tax_out : null, n: x.tax_in && taxes.has(x.tax_in) ? x.tax_in : null, gr: x.group_code, ind: x.industry_code, br: x.brand_code, nt: x.note ?? '', ex: x.excise_rate ?? null };
    });
    const r = await sql<{ inserted: boolean }>`
      INSERT INTO products (tenant_id, sku, name, unit, posting_group_code, tax_out_code, tax_in_code, group_code, industry_code, brand_code, note, excise_rate, source_system)
      SELECT ${tenantId}, x.sku, x.name, x.unit, x.g, x.o, x.n, x.gr, x.ind, x.br, x.nt, x.ex, 'default'
        FROM jsonb_to_recordset(${JSON.stringify(chunk)}::jsonb) AS x(sku text, name text, unit text, g text, o text, n text, gr text, ind text, br text, nt text, ex numeric)
      ON CONFLICT (tenant_id, sku) DO UPDATE SET name = EXCLUDED.name, unit = EXCLUDED.unit,
             posting_group_code = COALESCE(EXCLUDED.posting_group_code, products.posting_group_code), tax_out_code = COALESCE(EXCLUDED.tax_out_code, products.tax_out_code),
             tax_in_code = COALESCE(EXCLUDED.tax_in_code, products.tax_in_code), group_code = EXCLUDED.group_code, industry_code = EXCLUDED.industry_code,
             brand_code = EXCLUDED.brand_code, note = EXCLUDED.note, excise_rate = EXCLUDED.excise_rate, updated_at = now()
       WHERE (products.name, products.unit, products.posting_group_code, products.tax_out_code, products.tax_in_code, products.group_code, products.industry_code, products.brand_code, products.note, products.excise_rate)
             IS DISTINCT FROM (EXCLUDED.name, EXCLUDED.unit, COALESCE(EXCLUDED.posting_group_code, products.posting_group_code), COALESCE(EXCLUDED.tax_out_code, products.tax_out_code),
                               COALESCE(EXCLUDED.tax_in_code, products.tax_in_code), EXCLUDED.group_code, EXCLUDED.industry_code, EXCLUDED.brand_code, EXCLUDED.note, EXCLUDED.excise_rate)
      RETURNING (xmax = 0) AS inserted`.execute(trx);
    for (const x of r.rows) if (x.inserted) res.added++; else res.updated++;
  }
  if (noGroup) res.warnings.push(`${noGroup} mặt hàng chưa gán được nhóm hạch toán vì nhóm chưa có: quay về dữ liệu gốc của Mặt hàng – tài khoản (ACC17) trước`);
  const cls = await trx.selectFrom('item_classes').select((eb) => eb.fn.countAll().as('n')).where('tenant_id', '=', tenantId).executeTakeFirstOrThrow();
  if (!Number(cls.n)) res.warnings.push('Chưa có phân loại hàng hoá: quay về dữ liệu gốc của Phân loại hàng hoá (DM11) để nhóm / ngành / nhãn hàng hiện tên');
  return res;
}
