/** API mặt hàng – tài khoản hạch toán. */
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { sql } from 'kysely';
import { z } from 'zod';
import { db } from '../../db/client.js';
import { authOf, requirePermission } from '../../core/auth.js';
import { ok } from '../../core/http.js';
import { writeAudit } from '../../core/audit.js';
import { accountRepository } from '../accounts/account.repository.js';
import { tags, productAccountItem, type AccField, ACC_FIELDS, GROUP_COL, ACC_LABEL, code } from './product-route-common.js';

/** Mặt hàng – tài khoản hạch toán. */
export async function productAccountRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.get('/api/v1/product-accounts', {
    preHandler: requirePermission('catalog:read'),
    schema: {
      tags,
      summary: 'Mặt hàng – tài khoản (ACC17)',
      querystring: z.object({
        group: z.string().optional().describe('Mã nhóm hàng (gồm cả nhóm con); trống = mọi mặt hàng'),
        search: z.string().trim().optional(),
        limit: z.coerce.number().int().min(1).max(1_000_000).default(1_000_000),
      }),
    },
    handler: async (req) => {
      const { tenantId } = authOf(req);
      const f = req.query;
      const groupFilter = f.group
        ? sql`AND p.group_code IN (WITH RECURSIVE t AS (SELECT code FROM item_classes WHERE tenant_id = ${tenantId} AND kind = 'group' AND code = ${f.group}
              UNION SELECT c.code FROM item_classes c JOIN t ON c.parent_code = t.code WHERE c.tenant_id = ${tenantId} AND c.kind = 'group') SELECT code FROM t)`
        : sql``;
      const s = f.search ? `%${f.search.toLowerCase()}%` : null;
      const searchFilter = s ? sql`AND (lower(p.sku) LIKE ${s} OR lower(p.name) LIKE ${s} OR lower(p.note) LIKE ${s})` : sql``;
      const base = sql`FROM products p
        LEFT JOIN product_posting_groups g ON g.tenant_id = p.tenant_id AND g.code = COALESCE(p.posting_group_code, (SELECT code FROM product_posting_groups WHERE tenant_id = ${tenantId} AND is_default LIMIT 1))
        WHERE p.tenant_id = ${tenantId} ${groupFilter} ${searchFilter}`;
      const [rows, total] = await Promise.all([
        sql<Record<string, string | null>>`SELECT p.sku, p.name, p.unit, p.note, p.excise_rate, p.posting_group_code, p.tax_out_code, p.tax_in_code, p.group_code, p.is_active,
            g.code AS g_code, g.inventory_account, g.cogs_account, g.revenue_account, g.discount_account, g.sales_return_account ${base} ORDER BY p.sku LIMIT ${f.limit}`.execute(db),
        sql<{ n: string }>`SELECT COUNT(*) AS n ${base}`.execute(db),
      ]);
      return ok(rows.rows.map((p) => ({
        sku: p.sku, name: p.name, unit: p.unit, note: p.note ?? '', exciseRate: p.excise_rate === null ? null : Number(p.excise_rate),
        postingGroupCode: p.posting_group_code, effectiveGroup: p.g_code, taxOutCode: p.tax_out_code, taxInCode: p.tax_in_code, groupCode: p.group_code, isActive: Boolean(p.is_active),
        inventoryAccount: p.inventory_account, cogsAccount: p.cogs_account, revenueAccount: p.revenue_account, discountAccount: p.discount_account, salesReturnAccount: p.sales_return_account,
      })), { total: Number(total.rows[0]?.n ?? 0), limit: f.limit });
    },
  });

  r.put('/api/v1/product-accounts', {
    preHandler: requirePermission('settings:write'),
    schema: {
      tags,
      summary: 'Sửa mặt hàng – tài khoản hàng loạt',
      description: 'Trường không gửi = giữ nguyên. Đổi tài khoản: mặt hàng được gán sang nhóm hạch toán có đúng bộ năm tài khoản; chưa có nhóm như vậy thì tự tạo (mã NHT-Txxx).',
      body: z.object({ items: z.array(productAccountItem).min(1).max(5000) }),
    },
    handler: async (req) => {
      const auth = authOf(req);
      const items = req.body.items;
      const out = await db.transaction().execute(async (trx) => {
        const errors: string[] = [];
        const created: string[] = [];
        const groups = await trx.selectFrom('product_posting_groups').selectAll().where('tenant_id', '=', auth.tenantId).orderBy('code').execute();
        const keyOf = (a: Record<AccField, string | null>) => ACC_FIELDS.map((k) => a[k] ?? '').join('|');
        const accOf = (g: (typeof groups)[number]): Record<AccField, string | null> => Object.fromEntries(ACC_FIELDS.map((k) => [k, g[GROUP_COL[k]]])) as Record<AccField, string | null>;
        const byKey = new Map<string, string>();
        for (const g of groups) if (!byKey.has(keyOf(accOf(g)))) byKey.set(keyOf(accOf(g)), g.code);
        const byCode = new Map(groups.map((g) => [g.code, g]));
        const def = groups.find((g) => g.is_default);
        const accounts = await accountRepository.mapByCode(trx, auth.tenantId);
        const taxes = new Map((await trx.selectFrom('tax_codes').select(['code', 'direction']).where('tenant_id', '=', auth.tenantId).execute()).map((t) => [t.code, t.direction]));
        const products = new Map((await trx.selectFrom('products').select(['sku', 'posting_group_code', 'tax_out_code', 'tax_in_code', 'note', 'excise_rate']).where('tenant_id', '=', auth.tenantId).where('sku', 'in', items.map((i) => i.sku)).execute()).map((p) => [p.sku, p]));
        let seq = groups.filter((g) => /^NHT-T\d+$/.test(g.code)).reduce((m, g) => Math.max(m, Number(g.code.slice(5))), 0);
        let updated = 0;
        for (const it of items) {
          const p = products.get(it.sku);
          if (!p) { errors.push(`${it.sku}: mặt hàng chưa có trong danh mục`); continue; }
          const problems: string[] = [];
          for (const k of ACC_FIELDS) {
            const v = it[k];
            if (!v) continue;
            const a = accounts.get(v);
            if (!a) problems.push(`${ACC_LABEL[k]} ${v} không có`);
            else if (!a.is_posting) problems.push(`${ACC_LABEL[k]} ${v} là tài khoản tổng hợp`);
          }
          if (it.taxOutCode && taxes.get(it.taxOutCode) !== 'output') problems.push(`Mã VAT ra ${it.taxOutCode} không có (loại thuế đầu ra)`);
          if (it.taxInCode && taxes.get(it.taxInCode) !== 'input') problems.push(`Mã VAT vào ${it.taxInCode} không có (loại thuế đầu vào)`);
          if (problems.length) { errors.push(`${it.sku}: ${problems.join('; ')}`); continue; }
          const patch: Record<string, unknown> = {};
          if (ACC_FIELDS.some((k) => it[k] !== undefined)) {
            const cur = byCode.get(p.posting_group_code ?? '') ?? def;
            if (!cur) { errors.push(`${it.sku}: chưa có nhóm hạch toán mặc định`); continue; }
            const want = { ...accOf(cur) };
            for (const k of ACC_FIELDS) if (it[k] !== undefined) want[k] = it[k] || null;
            if (!want.inventoryAccount || !want.cogsAccount || !want.revenueAccount || !want.salesReturnAccount) { errors.push(`${it.sku}: TK kho, giá vốn, doanh thu, hàng bán trả lại không được trống`); continue; }
            const key = keyOf(want);
            let code = keyOf(accOf(cur)) === key ? cur.code : byKey.get(key);
            if (!code) {
              code = `NHT-T${String(++seq).padStart(3, '0')}`;
              const row = await trx.insertInto('product_posting_groups').values({
                tenant_id: auth.tenantId, code, name: `Tự tạo theo mặt hàng (${want.inventoryAccount}/${want.cogsAccount}/${want.revenueAccount})`,
                inventory_account: want.inventoryAccount, cogs_account: want.cogsAccount, revenue_account: want.revenueAccount, discount_account: want.discountAccount, sales_return_account: want.salesReturnAccount,
              }).returningAll().executeTakeFirstOrThrow();
              byKey.set(key, code); byCode.set(code, row); created.push(code);
            }
            if (code !== p.posting_group_code) patch.posting_group_code = code;
          }
          if (it.taxOutCode !== undefined && (it.taxOutCode || null) !== p.tax_out_code) patch.tax_out_code = it.taxOutCode || null;
          if (it.taxInCode !== undefined && (it.taxInCode || null) !== p.tax_in_code) patch.tax_in_code = it.taxInCode || null;
          if (it.note !== undefined && it.note !== p.note) patch.note = it.note;
          if (it.exciseRate !== undefined && (it.exciseRate ?? null) !== (p.excise_rate === null ? null : Number(p.excise_rate))) patch.excise_rate = it.exciseRate ?? null;
          if (!Object.keys(patch).length) continue;
          await trx.updateTable('products').set({ ...patch, updated_at: new Date() }).where('tenant_id', '=', auth.tenantId).where('sku', '=', it.sku).execute();
          updated++;
        }
        await writeAudit(trx, { tenantId: auth.tenantId, actor: auth.actor, action: 'product.accounts', objectType: 'product', objectId: `${items.length} mặt hàng`, after: { updated, created, skus: items.map((i) => i.sku).slice(0, 50) } });
        return { updated, skipped: items.length - updated - errors.length, createdGroups: created, errors };
      });
      return ok(out);
    },
  });
}
