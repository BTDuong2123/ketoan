/** API định mức chi phí. */
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { sql } from 'kysely';
import { fromCents, toCents } from '@ketoan/contracts';
import { db, toNumber } from '../../../db/client.js';
import { authOf, requirePermission } from '../../../core/auth.js';
import { ok } from '../../../core/http.js';
import { Errors } from '../../../core/errors.js';
import { writeAudit } from '../../../core/audit.js';
import { tags, month, branchIdOf, lastDay } from './planning-common.js';

/** Định mức chi phí và so sánh thực tế. */
export async function costNormRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();

  /* ------------------------------------------------------------------ định mức chi phí */
  r.get('/api/v1/cost-norms', {
    preHandler: requirePermission('reports:read'),
    schema: { tags, summary: 'Định mức chi phí của một tháng', querystring: z.object({ period: month }) },
    handler: async (req) => {
      const rows = await db.selectFrom('cost_norms as n').leftJoin('branches as b', 'b.id', 'n.branch_id')
        .select(['n.id', 'n.period', 'b.code as branch_code', 'n.department_code', 'n.cost_item_code', 'n.amount', 'n.note', 'n.updated_by', 'n.updated_at'])
        .where('n.tenant_id', '=', authOf(req).tenantId).where('n.period', '=', req.query.period).orderBy('b.code').orderBy('n.department_code').orderBy('n.cost_item_code').execute();
      return ok(rows.map((x) => ({ id: x.id, period: x.period, branchCode: x.branch_code, departmentCode: x.department_code, costItemCode: x.cost_item_code, amount: toNumber(x.amount), note: x.note, updatedBy: x.updated_by, updatedAt: x.updated_at })));
    },
  });

  r.put('/api/v1/cost-norms', {
    preHandler: requirePermission('catalog:write'),
    schema: {
      tags, summary: 'Ghi định mức chi phí của một tháng (số tiền 0 = bỏ định mức)',
      body: z.object({ period: month, items: z.array(z.object({ branchCode: z.string().trim().nullable().default(null), departmentCode: z.string().trim().nullable().default(null), costItemCode: z.string().trim().min(1), amount: z.number().min(0), note: z.string().trim().max(500).default('') })).min(1).max(5000) }),
    },
    handler: async (req) => {
      const auth = authOf(req);
      const b = req.body;
      const res = await db.transaction().execute(async (trx) => {
        const items = await trx.selectFrom('dimensions').select('code').where('tenant_id', '=', auth.tenantId).where('kind', '=', 'cost_item').execute();
        const known = new Set(items.map((x) => x.code));
        const bad = [...new Set(b.items.map((x) => x.costItemCode).filter((c) => !known.has(c)))];
        if (bad.length) throw Errors.validation(`Khoản mục không có trong danh mục: ${bad.join(', ')}`);
        const deps = new Set((await trx.selectFrom('dimensions').select('code').where('tenant_id', '=', auth.tenantId).where('kind', '=', 'department').execute()).map((x) => x.code));
        const badDep = [...new Set(b.items.map((x) => x.departmentCode).filter((c): c is string => Boolean(c) && !deps.has(c!)))];
        if (badDep.length) throw Errors.validation(`Bộ phận không có trong danh mục: ${badDep.join(', ')}`);
        let saved = 0;
        let removed = 0;
        for (const x of b.items) {
          const bid = await branchIdOf(trx, auth.tenantId, x.branchCode);
          await trx.deleteFrom('cost_norms').where('tenant_id', '=', auth.tenantId).where('period', '=', b.period).where('cost_item_code', '=', x.costItemCode)
            .where(bid ? sql<boolean>`branch_id = ${bid}` : sql<boolean>`branch_id IS NULL`)
            .where(x.departmentCode ? sql<boolean>`department_code = ${x.departmentCode}` : sql<boolean>`department_code IS NULL`).execute();
          if (x.amount > 0) {
            await trx.insertInto('cost_norms').values({ tenant_id: auth.tenantId, period: b.period, branch_id: bid, department_code: x.departmentCode || null, cost_item_code: x.costItemCode, amount: x.amount, note: x.note, updated_by: auth.actorName }).execute();
            saved++;
          } else removed++;
        }
        await writeAudit(trx, { tenantId: auth.tenantId, actor: auth.actor, action: 'cost-norms.save', objectType: 'cost_norm', objectId: b.period, after: { saved, removed } });
        return { saved, removed };
      });
      return ok(res);
    },
  });

  r.post('/api/v1/cost-norms/copy', {
    preHandler: requirePermission('catalog:write'),
    schema: { tags, summary: 'Chép định mức một tháng sang các tháng khác (ghi đè)', body: z.object({ from: month, to: z.array(month).min(1).max(36) }) },
    handler: async (req) => {
      const auth = authOf(req);
      const b = req.body;
      const res = await db.transaction().execute(async (trx) => {
        const src = await trx.selectFrom('cost_norms').selectAll().where('tenant_id', '=', auth.tenantId).where('period', '=', b.from).execute();
        if (!src.length) throw Errors.validation(`Tháng ${b.from} chưa có định mức`);
        for (const t of b.to.filter((x) => x !== b.from)) {
          await trx.deleteFrom('cost_norms').where('tenant_id', '=', auth.tenantId).where('period', '=', t).execute();
          await trx.insertInto('cost_norms').values(src.map((x) => ({ tenant_id: auth.tenantId, period: t, branch_id: x.branch_id, department_code: x.department_code, cost_item_code: x.cost_item_code, amount: x.amount, note: x.note, updated_by: auth.actorName }))).execute();
        }
        await writeAudit(trx, { tenantId: auth.tenantId, actor: auth.actor, action: 'cost-norms.copy', objectType: 'cost_norm', objectId: b.from, after: { to: b.to } });
        return { copied: src.length, months: b.to.length };
      });
      return ok(res);
    },
  });

  r.get('/api/v1/reports/cost-vs-norm', {
    preHandler: requirePermission('reports:read'),
    schema: {
      tags, summary: 'Chi phí thực tế so định mức theo chi nhánh × bộ phận × khoản mục',
      querystring: z.object({ from: month, to: month, account: z.string().trim().default('64').describe('Đầu số tài khoản chi phí (64 = 641, 642)') }),
    },
    handler: async (req) => {
      const { tenantId } = authOf(req);
      const q = req.query;
      const norms = await sql<{ branch: string | null; dep: string | null; item: string; amount: string }>`
        SELECT b.code AS branch, n.department_code AS dep, n.cost_item_code AS item, SUM(n.amount) AS amount
          FROM cost_norms n LEFT JOIN branches b ON b.id = n.branch_id
         WHERE n.tenant_id = ${tenantId} AND n.period BETWEEN ${q.from} AND ${q.to}
         GROUP BY 1, 2, 3`.execute(db);
      const actual = await sql<{ branch: string; dep: string; item: string; amount: string }>`
        SELECT b.code AS branch, COALESCE(l.dims->>'department', '') AS dep, COALESCE(l.dims->>'costItem', '') AS item, SUM(l.debit - l.credit) AS amount
          FROM ledger_lines l JOIN ledger_entries e ON e.id = l.entry_id JOIN branches b ON b.id = l.branch_id
         WHERE l.tenant_id = ${tenantId} AND l.account_code LIKE ${q.account + '%'} AND e.doc_type <> 'closing'
           AND l.posting_date BETWEEN ${`${q.from}-01`}::date AND ${lastDay(q.to)}::date
         GROUP BY 1, 2, 3`.execute(db);
      const dims = await db.selectFrom('dimensions').select(['kind', 'code', 'name']).where('tenant_id', '=', tenantId).where('kind', 'in', ['cost_item', 'department']).execute();
      const names = new Map(dims.filter((x) => x.kind === 'cost_item').map((x) => [x.code, x.name]));
      const depNames = new Map(dims.filter((x) => x.kind === 'department').map((x) => [x.code, x.name]));
      // Mỗi dòng định mức (chi nhánh | bộ phận | khoản mục, trống = mọi) so với tổng chi phí thực tế khớp với nó.
      // Chi phí không khớp định mức nào hiện riêng theo chi nhánh × khoản mục, "chưa có định mức".
      const rows = new Map<string, { branchCode: string; departmentCode: string; costItemCode: string; norm: number | null; actual: number }>();
      const get = (branch: string, dep: string, item: string) => {
        const k = `${branch}|${dep}|${item}`;
        let v = rows.get(k);
        if (!v) { v = { branchCode: branch, departmentCode: dep, costItemCode: item, norm: null, actual: 0 }; rows.set(k, v); }
        return v;
      };
      const normRows = norms.rows.map((n) => { const v = get(n.branch ?? '', n.dep ?? '', n.item); v.norm = (v.norm ?? 0) + toNumber(n.amount); return v; });
      const normKeys = [...new Set(normRows)];
      for (const a of actual.rows) {
        const hit = normKeys.filter((v) => v.costItemCode === a.item && (!v.branchCode || v.branchCode === a.branch) && (!v.departmentCode || v.departmentCode === a.dep));
        if (hit.length) for (const v of hit) v.actual += toNumber(a.amount);
        else get(a.branch, '', a.item).actual += toNumber(a.amount);
      }
      const out = [...rows.values()].filter((v) => v.norm !== null || v.actual !== 0).map((v) => {
        const diff = v.norm === null ? null : fromCents(toCents(v.actual) - toCents(v.norm));
        return {
          ...v, costItemName: v.costItemCode ? names.get(v.costItemCode) ?? '' : '(chưa gắn khoản mục)', departmentName: v.departmentCode ? depNames.get(v.departmentCode) ?? '' : '',
          actual: fromCents(toCents(v.actual)), diff, pct: v.norm ? Math.round((v.actual / v.norm) * 1000) / 10 : null, over: diff !== null && diff > 0,
        };
      }).sort((a, b) => a.branchCode.localeCompare(b.branchCode) || a.departmentCode.localeCompare(b.departmentCode) || a.costItemCode.localeCompare(b.costItemCode));
      return ok({ rows: out });
    },
  });
}
