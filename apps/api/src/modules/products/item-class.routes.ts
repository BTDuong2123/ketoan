/** API phân loại hàng. */
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { db } from '../../db/client.js';
import { authOf, requirePermission } from '../../core/auth.js';
import { Errors } from '../../core/errors.js';
import { ok, queryBool } from '../../core/http.js';
import { writeAudit } from '../../core/audit.js';
import { tags, ITEM_CLASS_KINDS, COLUMN, code, LABEL } from './product-route-common.js';

/** Phân loại hàng (nhóm, thương hiệu, ngành…). */
export async function itemClassRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.get('/api/v1/item-classes/:kind', {
    preHandler: requirePermission('catalog:read'),
    schema: { tags, summary: 'Nhãn hàng / ngành hàng / nhóm hàng / loại hàng', params: z.object({ kind: z.enum(ITEM_CLASS_KINDS) }) },
    handler: async (req) => {
      const auth = authOf(req);
      const kind = req.params.kind;
      const counts = await db.selectFrom('products').select([COLUMN[kind], (eb) => eb.fn.countAll<string>().as('n')]).where('tenant_id', '=', auth.tenantId).where(COLUMN[kind], 'is not', null).groupBy(COLUMN[kind]).execute();
      const n = new Map(counts.map((c) => [(c as Record<string, unknown>)[COLUMN[kind]] as string, Number(c.n)]));
      const rows = await db.selectFrom('item_classes').selectAll().where('tenant_id', '=', auth.tenantId).where('kind', '=', kind).orderBy('code').execute();
      return ok(rows.map((c) => ({ code: c.code, name: c.name, parentCode: c.parent_code, isActive: c.is_active, skuCode: c.sku_code, products: n.get(c.code) ?? 0 })));
    },
  });

  r.delete('/api/v1/item-classes/:kind/:code', {
    preHandler: requirePermission('catalog:write'),
    schema: { tags, summary: 'Xoá mã phân loại chưa dùng', params: z.object({ kind: z.enum(ITEM_CLASS_KINDS), code: z.string() }) },
    handler: async (req) => {
      const auth = authOf(req);
      const { kind, code: c } = req.params;
      await db.transaction().execute(async (trx) => {
        const before = await trx.selectFrom('item_classes').selectAll().where('tenant_id', '=', auth.tenantId).where('kind', '=', kind).where('code', '=', c).executeTakeFirst();
        if (!before) throw Errors.notFound(`${LABEL[kind]} ${c}`);
        const child = await trx.selectFrom('item_classes').select('code').where('tenant_id', '=', auth.tenantId).where('kind', '=', kind).where('parent_code', '=', c).limit(1).executeTakeFirst();
        if (child) throw Errors.conflict(`${LABEL[kind]} ${c} có mã con (${child.code}): xoá mã con trước`);
        const used = await trx.selectFrom('products').select('sku').where('tenant_id', '=', auth.tenantId).where(COLUMN[kind], '=', c).limit(1).executeTakeFirst();
        if (used) throw Errors.conflict(`${LABEL[kind]} ${c} đang gắn cho mặt hàng ${used.sku}: bỏ tích "Đang dùng" để ngừng`);
        await trx.deleteFrom('item_classes').where('id', '=', before.id).execute();
        await writeAudit(trx, { tenantId: auth.tenantId, actor: auth.actor, action: 'item_class.delete', objectType: `item_class:${kind}`, objectId: c, before });
      });
      return ok({ code: c });
    },
  });

  r.put('/api/v1/item-classes/:kind/:code', {
    preHandler: requirePermission('catalog:write'),
    schema: {
      tags,
      summary: 'Thêm hoặc sửa nhãn / ngành / nhóm / loại hàng (?new=1: thêm mới, báo trùng mã)',
      params: z.object({ kind: z.enum(ITEM_CLASS_KINDS), code: z.string().trim().min(1).max(64) }),
      querystring: z.object({ new: queryBool }),
      body: z.object({ name: z.string().trim().min(1).max(255), parentCode: code.optional(), isActive: z.boolean().default(true), skuCode: z.string().trim().max(20).regex(/^[0-9A-Za-z]*$/, 'Mã SKU chỉ gồm chữ và số').optional() }),
    },
    handler: async (req) => {
      const auth = authOf(req);
      const { kind, code: c } = req.params;
      const b = req.body;
      if (b.parentCode === c) throw Errors.validation(`${LABEL[kind]} cha không được là chính nó`);
      // Thêm mới mà trùng mã: báo lỗi — không ghi đè (đổi tên, đổi cha) mã đang dùng.
      if (req.query.new) {
        const dup = await db.selectFrom('item_classes').select(['name', 'parent_code']).where('tenant_id', '=', auth.tenantId).where('kind', '=', kind).where('code', '=', c).executeTakeFirst();
        if (dup) throw Errors.conflict(`Mã ${LABEL[kind].toLowerCase()} ${c} đã có: "${dup.name}"${dup.parent_code ? ` (thuộc ${dup.parent_code})` : ''} — chọn mã khác`);
      }
      if (b.parentCode) {
        const p = await db.selectFrom('item_classes').select('code').where('tenant_id', '=', auth.tenantId).where('kind', '=', kind).where('code', '=', b.parentCode).executeTakeFirst();
        if (!p) throw Errors.validation(`${LABEL[kind]} cha ${b.parentCode} chưa có`);
      }
      const values = { name: b.name, parent_code: b.parentCode || null, is_active: b.isActive, updated_at: new Date(), ...(b.skuCode !== undefined ? { sku_code: b.skuCode } : {}) };
      await db.transaction().execute(async (trx) => {
        await trx.insertInto('item_classes').values({ tenant_id: auth.tenantId, kind, code: c, ...values }).onConflict((oc) => oc.columns(['tenant_id', 'kind', 'code']).doUpdateSet(values)).execute();
        await writeAudit(trx, { tenantId: auth.tenantId, actor: auth.actor, action: 'item_class.save', objectType: `item_class:${kind}`, objectId: c, after: b });
      });
      return ok({ code: c });
    },
  });
}
