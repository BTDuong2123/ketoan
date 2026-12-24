/**
 * Kế hoạch tài chính (KT-30), định mức chi phí (KT-32), cảnh báo (KT-31).
 *
 *   GET    /api/v1/cash-plans?from=YYYY-MM&to=YYYY-MM          dòng kế hoạch thu / chi
 *   POST   /api/v1/cash-plans                                  thêm dòng (nhập tay)
 *   PATCH  /api/v1/cash-plans/:id                              sửa dòng
 *   DELETE /api/v1/cash-plans/:id
 *   POST   /api/v1/cash-plans/fill { period }                  điền từ khoản công nợ đến hạn trong tháng (phải thu → thu,
 *                                                              phải trả → chi; theo số còn nợ) và lịch thanh toán hợp đồng chưa trả
 *   GET    /api/v1/reports/cash-plan-vs-actual?from=&to=  kế hoạch so thực hiện theo tháng × chi nhánh × thu / chi
 *                                                              (thực hiện = tiền vào / ra TK 111, 112, 113, trừ chuyển tiền nội bộ)
 *   GET    /api/v1/cost-norms?period=YYYY-MM                   định mức chi phí
 *   PUT    /api/v1/cost-norms { period, items }                ghi hàng loạt (số tiền 0 = bỏ định mức)
 *   POST   /api/v1/cost-norms/copy { from, to[] }              chép định mức một tháng sang các tháng khác
 *   GET    /api/v1/reports/cost-vs-norm?from=&to=&account=  chi phí thực tế so định mức theo chi nhánh × bộ phận × khoản mục
 *   GET    /api/v1/alerts                                      cảnh báo ở Tổng quan
 */
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { sql } from 'kysely';
import { fromCents, toCents } from '@ketoan/contracts';
import { db, toNumber, type Db } from '../../../db/client.js';
import { authOf, requirePermission } from '../../../core/auth.js';
import { ok, idParamSchema } from '../../../core/http.js';
import { Errors } from '../../../core/errors.js';
import { writeAudit } from '../../../core/audit.js';
import { month, tags, branchIdOf, lastDay } from './planning-common.js';
import { costNormRoutes } from './cost-norm.routes.js';
import { alertRoutes } from './alert.routes.js';

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const planInput = z.object({
  period: month,
  branchCode: z.string().trim().nullable().default(null),
  direction: z.enum(['in', 'out']),
  costItemCode: z.string().trim().nullable().default(null),
  partnerCode: z.string().trim().nullable().default(null),
  dueDate: day.nullable().default(null),
  description: z.string().trim().max(500).default(''),
  amount: z.number().finite().min(0),
});

async function partnerIdOf(trx: Db, tenantId: string, code: string | null | undefined) {
  if (!code) return null;
  const p = await trx.selectFrom('partners').select('id').where('tenant_id', '=', tenantId).where('code', '=', code).executeTakeFirst();
  if (!p) throw Errors.validation(`Đối tượng ${code} không có`);
  return p.id;
}

export async function planningRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();

  /* ------------------------------------------------------------------ kế hoạch thu chi */
  r.get('/api/v1/cash-plans', {
    preHandler: requirePermission('reports:read'),
    schema: { tags, summary: 'Dòng kế hoạch thu / chi', querystring: z.object({ from: month, to: month }) },
    handler: async (req) => {
      const { tenantId } = authOf(req);
      const rows = await db.selectFrom('cash_plans as c').leftJoin('branches as b', 'b.id', 'c.branch_id').leftJoin('partners as p', 'p.id', 'c.partner_id')
        .select(['c.id', 'c.period', 'b.code as branch_code', 'c.direction', 'c.cost_item_code', 'p.code as partner_code', 'p.name as partner_name', 'c.due_date', 'c.description', 'c.amount', 'c.source', 'c.updated_by', 'c.updated_at'])
        .where('c.tenant_id', '=', tenantId).where('c.period', '>=', req.query.from).where('c.period', '<=', req.query.to)
        .orderBy('c.period').orderBy('c.direction').orderBy('c.due_date').orderBy('c.id').execute();
      return ok(rows.map((x) => ({
        id: x.id, period: x.period, branchCode: x.branch_code, direction: x.direction, costItemCode: x.cost_item_code, partnerCode: x.partner_code, partnerName: x.partner_name,
        dueDate: x.due_date, description: x.description, amount: toNumber(x.amount), source: x.source, updatedBy: x.updated_by, updatedAt: x.updated_at,
      })));
    },
  });

  r.post('/api/v1/cash-plans', {
    preHandler: requirePermission('documents:write'),
    schema: { tags, summary: 'Thêm dòng kế hoạch thu / chi', body: planInput },
    handler: async (req, reply) => {
      const auth = authOf(req);
      const b = req.body;
      const row = await db.transaction().execute(async (trx) => trx.insertInto('cash_plans').values({
        tenant_id: auth.tenantId, period: b.period, branch_id: await branchIdOf(trx, auth.tenantId, b.branchCode), direction: b.direction,
        cost_item_code: b.costItemCode || null, partner_id: await partnerIdOf(trx, auth.tenantId, b.partnerCode), due_date: b.dueDate, description: b.description,
        amount: b.amount, source: 'manual', updated_by: auth.actorName,
      }).returning('id').executeTakeFirstOrThrow());
      reply.code(201);
      return ok({ id: row.id });
    },
  });

  r.patch('/api/v1/cash-plans/:id', {
    preHandler: requirePermission('documents:write'),
    schema: { tags, summary: 'Sửa dòng kế hoạch thu / chi', params: idParamSchema, body: planInput },
    handler: async (req) => {
      const auth = authOf(req);
      const b = req.body;
      await db.transaction().execute(async (trx) => {
        const res = await trx.updateTable('cash_plans').set({
          period: b.period, branch_id: await branchIdOf(trx, auth.tenantId, b.branchCode), direction: b.direction, cost_item_code: b.costItemCode || null,
          partner_id: await partnerIdOf(trx, auth.tenantId, b.partnerCode), due_date: b.dueDate, description: b.description, amount: b.amount, updated_by: auth.actorName, updated_at: new Date(),
        }).where('tenant_id', '=', auth.tenantId).where('id', '=', req.params.id).executeTakeFirst();
        if (!Number(res.numUpdatedRows)) throw Errors.notFound('dòng kế hoạch');
      });
      return ok({ id: req.params.id });
    },
  });

  r.delete('/api/v1/cash-plans/:id', {
    preHandler: requirePermission('documents:write'),
    schema: { tags, summary: 'Xoá dòng kế hoạch thu / chi', params: idParamSchema },
    handler: async (req) => {
      const res = await db.deleteFrom('cash_plans').where('tenant_id', '=', authOf(req).tenantId).where('id', '=', req.params.id).executeTakeFirst();
      if (!Number(res.numDeletedRows)) throw Errors.notFound('dòng kế hoạch');
      return ok({ deleted: true });
    },
  });

  r.post('/api/v1/cash-plans/fill', {
    preHandler: requirePermission('documents:write'),
    schema: { tags, summary: 'Điền kế hoạch từ khoản công nợ đến hạn và lịch thanh toán hợp đồng', body: z.object({ period: month }) },
    handler: async (req) => {
      const auth = authOf(req);
      const p = req.body.period;
      const from = `${p}-01`;
      const to = lastDay(p);
      const res = await db.transaction().execute(async (trx) => {
        const debts = await sql<{ id: string; branch_id: string; partner_id: string; account_code: string; side: string; due_date: string; doc_no: string; remaining: string; name: string }>`
          SELECT d.id, d.branch_id, d.partner_id, d.account_code, d.side, d.due_date::text, d.doc_no, d.amount - d.settled_amount AS remaining, p.name
            FROM debt_items d JOIN partners p ON p.id = d.partner_id
           WHERE d.tenant_id = ${auth.tenantId} AND d.amount > d.settled_amount AND d.due_date BETWEEN ${from}::date AND ${to}::date
             AND ((d.side = 'debit' AND d.account_code LIKE '13%') OR (d.side = 'credit' AND d.account_code LIKE '33%'))`.execute(trx);
        const sched = await sql<{ id: string; contract_code: string; seq: number; due_date: string; amount: string; tax_amount: string; description: string; partner_code: string | null; contract_name: string | null }>`
          SELECT s.id, s.contract_code, s.seq, s.due_date::text, s.amount, s.tax_amount, s.description, d.extra->>'partnerCode' AS partner_code, d.name AS contract_name
            FROM contract_schedules s LEFT JOIN dimensions d ON d.tenant_id = s.tenant_id AND d.kind = 'contract' AND d.code = s.contract_code
           WHERE s.tenant_id = ${auth.tenantId} AND s.status = 'pending' AND s.due_date BETWEEN ${from}::date AND ${to}::date`.execute(trx);
        const partnerIds = new Map((await trx.selectFrom('partners').select(['id', 'code']).where('tenant_id', '=', auth.tenantId)
          .where('code', 'in', [...new Set(sched.rows.map((s) => s.partner_code).filter((x): x is string => Boolean(x))), '__none__']).execute()).map((x) => [x.code, x.id]));
        const rows = [
          ...debts.rows.map((d) => ({
            period: p, branch_id: d.branch_id, direction: d.side === 'debit' ? 'in' : 'out', cost_item_code: null, partner_id: d.partner_id, due_date: d.due_date,
            description: `${d.side === 'debit' ? 'Thu' : 'Trả'} ${d.name} — ${d.doc_no}`, amount: toNumber(d.remaining), source: 'debt', source_ref: `debt:${d.id}`,
          })),
          ...sched.rows.map((s) => ({
            period: p, branch_id: null, direction: 'out', cost_item_code: null, partner_id: (s.partner_code && partnerIds.get(s.partner_code)) || null, due_date: s.due_date,
            description: `Hợp đồng ${s.contract_code}${s.contract_name ? ` ${s.contract_name}` : ''} kỳ ${s.seq}${s.description ? ` — ${s.description}` : ''}`,
            amount: toNumber(s.amount) + toNumber(s.tax_amount), source: 'contract', source_ref: `contract:${s.id}`,
          })),
        ];
        // Dòng đã điền trước mà nay không còn (đã thanh toán hết, đổi hạn): bỏ.
        const keep = rows.map((x) => x.source_ref);
        const removed = await trx.deleteFrom('cash_plans').where('tenant_id', '=', auth.tenantId).where('period', '=', p).where('source', 'in', ['debt', 'contract'])
          .where('source_ref', 'not in', keep.length ? keep : ['__none__']).executeTakeFirst();
        for (const x of rows) {
          await trx.insertInto('cash_plans').values({ tenant_id: auth.tenantId, ...x, updated_by: auth.actorName })
            .onConflict((oc) => oc.columns(['tenant_id', 'source_ref']).where('source_ref', 'is not', null).doUpdateSet({
              period: x.period, branch_id: x.branch_id, direction: x.direction, partner_id: x.partner_id, due_date: x.due_date, description: x.description, amount: x.amount, updated_by: auth.actorName, updated_at: new Date(),
            })).execute();
        }
        await writeAudit(trx, { tenantId: auth.tenantId, actor: auth.actor, action: 'cash-plans.fill', objectType: 'cash_plan', objectId: p, after: { debts: debts.rows.length, contracts: sched.rows.length } });
        return { debts: debts.rows.length, contracts: sched.rows.length, removed: Number(removed.numDeletedRows) };
      });
      return ok(res);
    },
  });

  r.get('/api/v1/reports/cash-plan-vs-actual', {
    preHandler: requirePermission('reports:read'),
    schema: { tags, summary: 'Kế hoạch thu chi so với thực hiện', querystring: z.object({ from: month, to: month }) },
    handler: async (req) => {
      const { tenantId } = authOf(req);
      const q = req.query;
      const plan = await sql<{ period: string; branch: string; direction: string; amount: string }>`
        SELECT c.period, COALESCE(b.code, '') AS branch, c.direction, SUM(c.amount) AS amount
          FROM cash_plans c LEFT JOIN branches b ON b.id = c.branch_id
         WHERE c.tenant_id = ${tenantId} AND c.period BETWEEN ${q.from} AND ${q.to}
         GROUP BY 1, 2, 3`.execute(db);
      const actual = await sql<{ period: string; branch: string; inflow: string; outflow: string }>`
        SELECT to_char(l.posting_date, 'YYYY-MM') AS period, b.code AS branch, SUM(l.debit) AS inflow, SUM(l.credit) AS outflow
          FROM ledger_lines l JOIN ledger_entries e ON e.id = l.entry_id JOIN branches b ON b.id = l.branch_id
         WHERE l.tenant_id = ${tenantId} AND (l.account_code LIKE '111%' OR l.account_code LIKE '112%' OR l.account_code LIKE '113%')
           AND l.posting_date BETWEEN ${`${q.from}-01`}::date AND ${lastDay(q.to)}::date AND e.doc_type NOT IN ('cash_transfer', 'closing', 'opening')
         GROUP BY 1, 2`.execute(db);
      const key = (period: string, branch: string) => `${period}|${branch}`;
      const map = new Map<string, { period: string; branchCode: string; planIn: number; planOut: number; actualIn: number; actualOut: number }>();
      const get = (period: string, branch: string) => {
        const k = key(period, branch);
        let v = map.get(k);
        if (!v) { v = { period, branchCode: branch, planIn: 0, planOut: 0, actualIn: 0, actualOut: 0 }; map.set(k, v); }
        return v;
      };
      for (const x of plan.rows) { const v = get(x.period, x.branch); if (x.direction === 'in') v.planIn += toNumber(x.amount); else v.planOut += toNumber(x.amount); }
      for (const x of actual.rows) { const v = get(x.period, x.branch); v.actualIn += toNumber(x.inflow); v.actualOut += toNumber(x.outflow); }
      const rows = [...map.values()].sort((a, b) => a.period.localeCompare(b.period) || a.branchCode.localeCompare(b.branchCode)).map((v) => ({
        ...v, planNet: fromCents(toCents(v.planIn) - toCents(v.planOut)), actualNet: fromCents(toCents(v.actualIn) - toCents(v.actualOut)),
        diffIn: fromCents(toCents(v.actualIn) - toCents(v.planIn)), diffOut: fromCents(toCents(v.actualOut) - toCents(v.planOut)),
      }));
      return ok({ rows });
    },
  });

  await costNormRoutes(app);
  await alertRoutes(app);
}
