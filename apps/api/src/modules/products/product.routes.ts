/**
 * Danh mục mặt hàng và phân loại hàng hoá.
 *   GET /api/v1/products?search=&brand=&industry=&group=&type=&postingGroup=&status=&page=&pageSize=
 *   PUT /api/v1/products/:sku            kế toán sửa một mặt hàng (phân loại, nhóm hạch toán, loại thuế, ghi chú, khoá)
 *   DELETE /api/v1/products/:sku         xoá mặt hàng chưa có nhập xuất
 *   DELETE /api/v1/item-classes/:kind/:code   xoá mã phân loại chưa gắn mặt hàng, chưa có mã con
 *   PUT /api/v1/products                 đồng bộ danh mục từ hệ thống bán hàng / mua hàng (tối đa 2000 mặt hàng)
 *   GET /api/v1/product-accounts?group=&search=   mặt hàng – tài khoản (ACC17): bộ tài khoản theo nhóm hạch toán, loại thuế, ghi chú, TTĐB
 *   PUT /api/v1/product-accounts                  sửa hàng loạt (tối đa 5000); đổi tài khoản → gán sang nhóm hạch toán có đúng bộ tài khoản (chưa có thì tự tạo)
 *   GET /api/v1/item-classes/:kind       nhãn hàng / ngành hàng / nhóm hàng / loại hàng
 *   PUT /api/v1/item-classes/:kind/:code thêm hoặc sửa
 */
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { sql } from 'kysely';
import { z } from 'zod';
import { db, type Db } from '../../db/client.js';
import { authOf, requirePermission } from '../../core/auth.js';
import { Errors } from '../../core/errors.js';
import { ok, pageMeta, pageQuerySchema } from '../../core/http.js';
import { writeAudit } from '../../core/audit.js';
import { deleteProduct } from '../catalog/catalog.service.js';
import { type ClassKind, code, tags, ITEM_CLASS_KINDS, COLUMN, LABEL } from './product-route-common.js';
import { productAccountRoutes } from './product-account.routes.js';
import { itemClassRoutes } from './item-class.routes.js';

export { ITEM_CLASS_KINDS } from './product-route-common.js';

/** Thêm mã phân loại chưa có (tên = tên gửi kèm hoặc mã). Có tên thì cập nhật tên. */
async function ensureClasses(trx: Db, tenantId: string, items: { kind: ClassKind; code: string; name?: string }[]) {
  for (const it of items) {
    if (!it.code) continue;
    await trx
      .insertInto('item_classes')
      .values({ tenant_id: tenantId, kind: it.kind, code: it.code, name: it.name || it.code })
      .onConflict((oc) => oc.columns(['tenant_id', 'kind', 'code']).doUpdateSet(it.name ? { name: it.name } : { code: it.code }))
      .execute();
  }
}

const syncItem = z.object({
  sku: z.string().trim().min(1).max(64),
  name: z.string().trim().max(500).default(''),
  unit: z.string().trim().max(32).default(''),
  postingGroupCode: code.optional(),
  brandCode: code.optional(), brandName: z.string().trim().max(255).optional(),
  industryCode: code.optional(), industryName: z.string().trim().max(255).optional(),
  groupCode: code.optional(), groupName: z.string().trim().max(255).optional(),
  typeCode: code.optional(), typeName: z.string().trim().max(255).optional(),
  isActive: z.boolean().optional(),
});

/** Bỏ dấu tiếng Việt + chữ thường (phía máy chủ JS và phía SQL giống nhau) — tìm mặt hàng không phân biệt dấu. */
const DIACRITIC_FROM = 'àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ';

const DIACRITIC_TO = 'aaaaaaaaaaaaaaaaaeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyyd';
export const stripDiacritics = (s: string) => [...s.toLowerCase()].map((c) => { const k = DIACRITIC_FROM.indexOf(c); return k >= 0 ? DIACRITIC_TO[k] : c; }).join('').trim();
const PLAIN = (col: 'sku' | 'name' | 'note') => sql`translate(lower(${sql.ref(col)}), ${DIACRITIC_FROM}, ${DIACRITIC_TO})`;

export async function productRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.get('/api/v1/products', {
    preHandler: requirePermission('catalog:read'),
    schema: {
      tags,
      summary: 'Danh sách mặt hàng',
      querystring: pageQuerySchema.extend({
        search: z.string().trim().optional(),
        brand: z.string().optional(), industry: z.string().optional(), group: z.string().optional(), type: z.string().optional(),
        postingGroup: z.string().optional().describe('Mã nhóm hạch toán; "-" = chưa gán'),
        status: z.enum(['all', 'active', 'inactive']).default('all'),
        parent: z.string().trim().max(64).optional().describe('Mã hàng cha: liệt kê các mã con của mã này'),
      }),
    },
    handler: async (req) => {
      const auth = authOf(req);
      const f = req.query;
      let q = db.selectFrom('products').where('tenant_id', '=', auth.tenantId);
      if (f.search) {
        // Không phân biệt dấu, nhiều từ: "sua tuoi 110" khớp "Sữa tươi TH 110ml" (mỗi từ phải có trong mã / tên / ghi chú).
        for (const w of stripDiacritics(f.search).split(/\s+/).filter(Boolean).slice(0, 6)) {
          const s = `%${w}%`;
          q = q.where((eb) => eb.or([eb(sql`${PLAIN('sku')}`, 'like', s), eb(sql`${PLAIN('name')}`, 'like', s), eb(sql`${PLAIN('note')}`, 'like', s)]));
        }
      }
      for (const k of ITEM_CLASS_KINDS) {
        const v = f[k];
        if (!v) continue;
        if (v === '-') q = q.where(COLUMN[k], 'is', null);
        // Nhóm hàng là cây: chọn một nhóm thì lấy cả mặt hàng của các nhóm con.
        else if (k === 'group') q = q.where('group_code', 'in', sql<string>`(WITH RECURSIVE t AS (SELECT code FROM item_classes WHERE tenant_id = ${auth.tenantId} AND kind = 'group' AND code = ${v}
              UNION SELECT c.code FROM item_classes c JOIN t ON c.parent_code = t.code WHERE c.tenant_id = ${auth.tenantId} AND c.kind = 'group') SELECT code FROM t)`);
        else q = q.where(COLUMN[k], '=', v);
      }
      if (f.postingGroup) q = f.postingGroup === '-' ? q.where('posting_group_code', 'is', null) : q.where('posting_group_code', '=', f.postingGroup);
      if (f.status !== 'all') q = q.where('is_active', '=', f.status === 'active');
      if (f.parent) q = q.where('parent_sku', '=', f.parent);
      const [rows, total] = await Promise.all([
        q.selectAll().orderBy('sku').limit(f.pageSize).offset((f.page - 1) * f.pageSize).execute(),
        q.select((eb) => eb.fn.countAll<string>().as('n')).executeTakeFirst(),
      ]);
      return ok(rows.map((p) => ({
        sku: p.sku, name: p.name, unit: p.unit, postingGroupCode: p.posting_group_code, brandCode: p.brand_code, industryCode: p.industry_code,
        groupCode: p.group_code, typeCode: p.type_code, isActive: p.is_active, sourceSystem: p.source_system,
        note: p.note, exciseRate: p.excise_rate === null ? null : Number(p.excise_rate), taxOutCode: p.tax_out_code, taxInCode: p.tax_in_code, updatedAt: p.updated_at, parentSku: p.parent_sku,
      })), pageMeta(f, Number(total?.n ?? 0)));
    },
  });

  r.put('/api/v1/products/:sku', {
    preHandler: requirePermission('catalog:write'),
    schema: {
      tags,
      summary: 'Sửa một mặt hàng (phân loại, nhóm hạch toán, khoá)',
      params: z.object({ sku: z.string().trim().min(1).max(64) }),
      body: z.object({
        name: z.string().trim().max(500).optional(), unit: z.string().trim().max(32).optional(),
        postingGroupCode: code.nullish(), brandCode: code.nullish(), industryCode: code.nullish(), groupCode: code.nullish(), typeCode: code.nullish(),
        isActive: z.boolean().optional(),
        note: z.string().max(500).optional(), taxOutCode: code.nullish(), taxInCode: code.nullish(), exciseRate: z.coerce.number().min(0).max(100).nullish(),
      }),
    },
    handler: async (req) => {
      const auth = authOf(req);
      const b = req.body;
      await db.transaction().execute(async (trx) => {
        for (const k of ITEM_CLASS_KINDS) {
          const v = b[`${k}Code` as const];
          if (v) {
            const found = await trx.selectFrom('item_classes').select('code').where('tenant_id', '=', auth.tenantId).where('kind', '=', k).where('code', '=', v).executeTakeFirst();
            if (!found) throw Errors.validation(`${LABEL[k]} ${v} chưa có trong danh mục`);
          }
        }
        if (b.postingGroupCode) {
          const g = await trx.selectFrom('product_posting_groups').select('code').where('tenant_id', '=', auth.tenantId).where('code', '=', b.postingGroupCode).executeTakeFirst();
          if (!g) throw Errors.validation(`Nhóm hạch toán ${b.postingGroupCode} chưa có`);
        }
        const patch: Record<string, unknown> = { updated_at: new Date() };
        if (b.name !== undefined) patch.name = b.name;
        if (b.unit !== undefined) patch.unit = b.unit;
        if (b.postingGroupCode !== undefined) patch.posting_group_code = b.postingGroupCode || null;
        for (const k of ITEM_CLASS_KINDS) { const v = b[`${k}Code` as const]; if (v !== undefined) patch[COLUMN[k]] = v || null; }
        if (b.isActive !== undefined) patch.is_active = b.isActive;
        if (b.note !== undefined) patch.note = b.note;
        if (b.exciseRate !== undefined) patch.excise_rate = b.exciseRate ?? null;
        for (const [key, col, dir] of [['taxOutCode', 'tax_out_code', 'output'], ['taxInCode', 'tax_in_code', 'input']] as const) {
          const v = b[key];
          if (v === undefined) continue;
          if (v) {
            const t = await trx.selectFrom('tax_codes').select('direction').where('tenant_id', '=', auth.tenantId).where('code', '=', v).executeTakeFirst();
            if (!t || t.direction !== dir) throw Errors.validation(`Loại thuế ${v} không có (cần loại thuế ${dir === 'output' ? 'đầu ra' : 'đầu vào'})`);
          }
          patch[col] = v || null;
        }
        await trx
          .insertInto('products')
          .values({ tenant_id: auth.tenantId, sku: req.params.sku, name: b.name ?? '', unit: b.unit ?? '', source_system: 'manual' })
          .onConflict((oc) => oc.columns(['tenant_id', 'sku']).doNothing())
          .execute();
        await trx.updateTable('products').set(patch).where('tenant_id', '=', auth.tenantId).where('sku', '=', req.params.sku).execute();
        await writeAudit(trx, { tenantId: auth.tenantId, actor: auth.actor, action: 'product.update', objectType: 'product', objectId: req.params.sku, after: b });
      });
      return ok({ sku: req.params.sku });
    },
  });

  r.put('/api/v1/products', {
    preHandler: requirePermission('catalog:write'),
    schema: {
      tags,
      summary: 'Đồng bộ danh mục mặt hàng từ hệ thống bán hàng / mua hàng',
      description: 'Tạo mới hoặc cập nhật theo mã hàng. Trường để trống không xoá thông tin cũ. Mã phân loại chưa có thì tự thêm (tên = tên gửi kèm hoặc mã).',
      body: z.object({ source: z.string().trim().max(32).default('external'), products: z.array(syncItem).min(1).max(2000) }),
    },
    handler: async (req) => {
      const auth = authOf(req);
      const { source, products } = req.body;
      await db.transaction().execute(async (trx) => {
        await ensureClasses(trx, auth.tenantId, products.flatMap((p) => ITEM_CLASS_KINDS.map((k) => ({ kind: k, code: p[`${k}Code` as const] ?? '', name: p[`${k}Name` as const] }))));
        const groups = new Set((await trx.selectFrom('product_posting_groups').select('code').where('tenant_id', '=', auth.tenantId).execute()).map((g) => g.code));
        const badGroups = [...new Set(products.map((p) => p.postingGroupCode).filter((g): g is string => Boolean(g) && !groups.has(g!)))];
        if (badGroups.length) throw Errors.validation(`Nhóm hạch toán chưa có: ${badGroups.join(', ')}`);
        for (const p of products) {
          await trx
            .insertInto('products')
            .values({
              tenant_id: auth.tenantId, sku: p.sku, name: p.name, unit: p.unit, posting_group_code: p.postingGroupCode ?? null,
              brand_code: p.brandCode || null, industry_code: p.industryCode || null, group_code: p.groupCode || null, type_code: p.typeCode || null,
              is_active: p.isActive ?? true, source_system: source,
            })
            .onConflict((oc) => oc.columns(['tenant_id', 'sku']).doUpdateSet({
              name: sql<string>`COALESCE(NULLIF(excluded.name, ''), products.name)`,
              unit: sql<string>`COALESCE(NULLIF(excluded.unit, ''), products.unit)`,
              posting_group_code: sql<string>`COALESCE(excluded.posting_group_code, products.posting_group_code)`,
              brand_code: sql<string>`COALESCE(excluded.brand_code, products.brand_code)`,
              industry_code: sql<string>`COALESCE(excluded.industry_code, products.industry_code)`,
              group_code: sql<string>`COALESCE(excluded.group_code, products.group_code)`,
              type_code: sql<string>`COALESCE(excluded.type_code, products.type_code)`,
              ...(p.isActive !== undefined ? { is_active: p.isActive } : {}),
              source_system: source,
              updated_at: new Date(),
            }))
            .execute();
        }
        await writeAudit(trx, { tenantId: auth.tenantId, actor: auth.actor, action: 'product.sync', objectType: 'product', objectId: `${products.length} mặt hàng`, after: { source, skus: products.map((p) => p.sku).slice(0, 50) } });
      });
      return ok({ count: products.length });
    },
  });

  r.delete('/api/v1/products/:sku', {
    preHandler: requirePermission('catalog:write'),
    schema: { tags, summary: 'Xoá mặt hàng chưa có nhập xuất', params: z.object({ sku: z.string() }) },
    handler: async (req) => {
      const auth = authOf(req);
      const { sku } = req.params;
      // Xoá kèm đơn vị tính, giá và báo hệ thống bán hàng xoá theo (catalog_tombstones).
      await db.transaction().execute((trx) => deleteProduct(trx, auth.tenantId, auth.actor, sku));
      return ok({ sku });
    },
  });

  await productAccountRoutes(app);
  await itemClassRoutes(app);
}
