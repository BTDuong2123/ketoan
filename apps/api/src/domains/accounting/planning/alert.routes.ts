/** API cảnh báo kế hoạch, định mức. */
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { sql } from 'kysely';
import { db, toNumber } from '../../../db/client.js';
import { authOf, requirePermission } from '../../../core/auth.js';
import { ok } from '../../../core/http.js';
import { tags, todayVN, addDays } from './planning-common.js';

/** Cảnh báo kế hoạch, định mức. */
export async function alertRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();

  /* ------------------------------------------------------------------ cảnh báo */
  r.get('/api/v1/alerts', {
    preHandler: requirePermission('reports:read'),
    schema: { tags, summary: 'Cảnh báo: công nợ quá hạn / sắp đến hạn, kỳ thanh toán hợp đồng, hợp đồng sắp hết hạn, chi phí vượt định mức' },
    handler: async (req) => {
      const { tenantId } = authOf(req);
      const today = todayVN();
      const debt = await sql<{ kind: string; side: string; n: string; amount: string }>`
        SELECT CASE WHEN due_date < ${today}::date THEN 'overdue' ELSE 'soon' END AS kind, side, COUNT(*) AS n, SUM(amount - settled_amount) AS amount
          FROM debt_items
         WHERE tenant_id = ${tenantId} AND amount > settled_amount AND due_date <= ${addDays(today, 7)}::date
           AND ((side = 'debit' AND account_code LIKE '13%') OR (side = 'credit' AND account_code LIKE '33%'))
         GROUP BY 1, 2`.execute(db);
      const pick = (kind: string, side: string) => debt.rows.find((x) => x.kind === kind && x.side === side);
      const dv = (kind: string, side: string) => ({ count: Number(pick(kind, side)?.n ?? 0), amount: toNumber(pick(kind, side)?.amount ?? 0) });
      const schedules = await sql<{ contract_code: string; seq: number; due_date: string; amount: string; tax_amount: string; name: string | null }>`
        SELECT s.contract_code, s.seq, s.due_date::text, s.amount, s.tax_amount, d.name
          FROM contract_schedules s LEFT JOIN dimensions d ON d.tenant_id = s.tenant_id AND d.kind = 'contract' AND d.code = s.contract_code
         WHERE s.tenant_id = ${tenantId} AND s.status = 'pending' AND s.due_date <= ${addDays(today, 15)}::date
         ORDER BY s.due_date LIMIT 20`.execute(db);
      const expiring = await sql<{ code: string; name: string; end_date: string }>`
        SELECT code, name, extra->>'endDate' AS end_date FROM dimensions
         WHERE tenant_id = ${tenantId} AND kind = 'contract' AND is_active AND COALESCE(extra->>'endDate', '') <> ''
           AND (extra->>'endDate') BETWEEN ${today} AND ${addDays(today, 30)}
         ORDER BY 3 LIMIT 20`.execute(db);
      return ok({
        today,
        receivable: { overdue: dv('overdue', 'debit'), dueSoon: dv('soon', 'debit') },
        payable: { overdue: dv('overdue', 'credit'), dueSoon: dv('soon', 'credit') },
        contractPayments: schedules.rows.map((s) => ({ contractCode: s.contract_code, contractName: s.name ?? '', seq: s.seq, dueDate: s.due_date, amount: toNumber(s.amount) + toNumber(s.tax_amount), overdue: s.due_date < today })),
        contractsExpiring: expiring.rows.map((c) => ({ code: c.code, name: c.name, endDate: c.end_date })),
      });
    },
  });
}
