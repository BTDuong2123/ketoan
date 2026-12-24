/** API nhóm đối tượng. */
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { db } from '../../db/client.js';
import { authOf, requirePermission } from '../../core/auth.js';
import { ok } from '../../core/http.js';
import { writeAudit } from '../../core/audit.js';
import { Errors } from '../../core/errors.js';
import { tags, KINDS, assertGroups } from './partner-common.js';

/** Nhóm đối tượng. */
export async function partnerGroupRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.delete('/api/v1/partner-groups/:code', {
    preHandler: requirePermission('catalog:write'),
    schema: { tags, summary: 'Xoá nhóm đối tượng chưa dùng', params: z.object({ code: z.string() }) },
    handler: async (req) => {
      const auth = authOf(req);
      const code = req.params.code;
      await db.transaction().execute(async (trx) => {
        const before = await trx.selectFrom('partner_groups').selectAll().where('tenant_id', '=', auth.tenantId).where('code', '=', code).executeTakeFirst();
        if (!before) throw Errors.notFound(`nhóm ${code}`);
        const used = await trx.selectFrom('partners').select('code').where('tenant_id', '=', auth.tenantId).where('group_code', '=', code).limit(1).executeTakeFirst()
          ?? await trx.selectFrom('partner_groups').select('code').where('tenant_id', '=', auth.tenantId).where('parent_code', '=', code).limit(1).executeTakeFirst();
        if (used) throw Errors.conflict(`Nhóm ${code} đang dùng (${used.code}): bỏ tích "Đang dùng" để ngừng`);
        await trx.deleteFrom('partner_groups').where('id', '=', before.id).execute();
        await writeAudit(trx, { tenantId: auth.tenantId, actor: auth.actor, action: 'partner_group.delete', objectType: 'partner_group', objectId: code, before });
      });
      return ok({ code });
    },
  });

  r.get('/api/v1/partner-groups', {
    preHandler: requirePermission('catalog:read'),
    schema: { tags, summary: 'Nhóm đối tượng' },
    handler: async (req) => {
      const auth = authOf(req);
      const rows = await db
        .selectFrom('partner_groups as g')
        .leftJoin(
          (eb) => eb.selectFrom('partners').select(['group_code', (x) => x.fn.countAll<string>().as('n')]).where('tenant_id', '=', auth.tenantId).groupBy('group_code').as('c'),
          (j) => j.onRef('c.group_code', '=', 'g.code'),
        )
        .select(['g.code', 'g.name', 'g.parent_code', 'g.kind', 'g.note', 'g.is_active', 'c.n'])
        .where('g.tenant_id', '=', auth.tenantId)
        .orderBy('g.code')
        .execute();
      return ok(rows.map((g) => ({ code: g.code, name: g.name, parentCode: g.parent_code, kind: g.kind, note: g.note, isActive: g.is_active, partners: Number(g.n ?? 0) })));
    },
  });

  r.put('/api/v1/partner-groups/:code', {
    preHandler: requirePermission('catalog:write'),
    schema: {
      tags,
      summary: 'Thêm hoặc sửa nhóm đối tượng',
      params: z.object({ code: z.string().trim().min(1).max(64) }),
      body: z.object({
        name: z.string().trim().min(1).max(255),
        parentCode: z.string().trim().max(64).optional(),
        kind: z.enum([...KINDS, 'any']).default('any'),
        note: z.string().trim().max(500).default(''),
        isActive: z.boolean().default(true),
      }),
    },
    handler: async (req) => {
      const auth = authOf(req);
      const { code } = req.params;
      const b = req.body;
      if (b.parentCode === code) throw Errors.validation('Nhóm cha không được là chính nó');
      if (b.parentCode) await assertGroups(db, auth.tenantId, [b.parentCode]);
      const values = { name: b.name, parent_code: b.parentCode || null, kind: b.kind, note: b.note, is_active: b.isActive };
      await db.transaction().execute(async (trx) => {
        await trx.insertInto('partner_groups').values({ tenant_id: auth.tenantId, code, ...values }).onConflict((oc) => oc.columns(['tenant_id', 'code']).doUpdateSet(values)).execute();
        await writeAudit(trx, { tenantId: auth.tenantId, actor: auth.actor, action: 'partner_group.save', objectType: 'partner_group', objectId: code, after: b });
      });
      return ok({ code });
    },
  });
}
