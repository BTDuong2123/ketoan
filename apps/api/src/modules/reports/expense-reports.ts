/** Chi phí theo khoản mục, bộ phận; lãi lỗ theo hợp đồng. */
import { ANALYSIS_DIMS, fromCents, toCents } from '@ketoan/contracts';
import { sql } from 'kysely';
import { db, toNumber } from '../../db/client.js';
import type { Scope } from './report-scope.js';

/** Cột gom được ở báo cáo chi phí: các chiều phân tích trên dòng sổ, cộng tài khoản. */
export const EXPENSE_GROUPS = [...ANALYSIS_DIMS.map((d) => d.field), 'account'] as const;

export type ExpenseGroup = (typeof EXPENSE_GROUPS)[number];

/**
 * Chi phí theo chiều phân tích: phát sinh (Nợ − Có) của các tài khoản bắt đầu bằng `accountPrefix`,
 * gom theo các chiều chọn (khoản mục, bộ phận, hợp đồng, nhân viên, vụ việc, dự án, nguồn vốn) và / hoặc tài khoản.
 * Không tính bút toán kết chuyển. Dòng không gắn mã nào gom vào nhóm "(chưa phân loại)".
 */
export async function expenseByDimension(a: Scope & { accountPrefix: string; groupBy: ExpenseGroup[] }) {
  const branchFilter = a.branchIds ? sql`AND l.branch_id = ANY(${a.branchIds}::bigint[])` : sql``;
  const groups = a.groupBy.length ? a.groupBy : (['costItem'] as ExpenseGroup[]);
  const col = (k: ExpenseGroup) => (k === 'account' ? sql`l.account_code` : sql`COALESCE(l.dims->>${k}, '')`);
  const selects = sql.join(groups.map((k, i) => sql`${col(k)} AS ${sql.ref(`g${i}`)}`), sql`, `);
  const groupNums = sql.raw(groups.map((_, i) => String(i + 1)).join(', '));
  const res = await sql<Record<string, string>>`
    SELECT ${selects}, SUM(l.debit - l.credit) AS amount
      FROM ledger_lines l
      JOIN ledger_entries e ON e.id = l.entry_id
     WHERE l.tenant_id = ${a.tenantId}
       AND l.posting_date BETWEEN ${a.from}::date AND ${a.to}::date
       AND l.account_code LIKE ${a.accountPrefix + '%'}
       AND e.doc_type <> 'closing'
       ${branchFilter}
     GROUP BY ${groupNums}
    HAVING SUM(l.debit - l.credit) <> 0
     ORDER BY ${groupNums}`.execute(db);

  const dims = await db.selectFrom('dimensions').select(['kind', 'code', 'name']).where('tenant_id', '=', a.tenantId).execute();
  const accounts = await db.selectFrom('accounts').select(['code', 'name']).where('tenant_id', '=', a.tenantId).where('code', 'like', `${a.accountPrefix}%`).execute();
  const dimName = new Map(dims.map((d) => [`${d.kind}|${d.code}`, d.name]));
  const accName = new Map(accounts.map((x) => [x.code, x.name]));
  const kindOf = Object.fromEntries(ANALYSIS_DIMS.map((d) => [d.field, d.kind])) as Record<string, string>;
  const rows = res.rows.map((r) => {
    const out: Record<string, string | number> = { amount: toNumber(r.amount) };
    groups.forEach((k, i) => {
      const code = r[`g${i}`] ?? '';
      if (k === 'account') {
        out.accountCode = code;
        out.accountName = accName.get(code) ?? '';
      } else {
        out[k] = code;
        out[`${k}Name`] = code ? dimName.get(`${kindOf[k]}|${code}`) ?? '' : '';
      }
    });
    return out;
  });
  return { groupBy: groups, rows, total: fromCents(rows.reduce((s, r) => s + toCents(r.amount as number), 0)) };
}

/**
 * Lãi lỗ theo hợp đồng (ACC70 tổng hợp, ACC71 chi tiết theo tài khoản): doanh thu, thu nhập (TK loại 5, 7: Có − Nợ)
 * trừ giá vốn, chi phí (TK loại 6, 8: Nợ − Có) của các dòng sổ có gắn hợp đồng. Không tính bút toán kết chuyển.
 */
export async function profitByContract(a: Scope & { detail: boolean; contract?: string }) {
  const branchFilter = a.branchIds ? sql`AND l.branch_id = ANY(${a.branchIds}::bigint[])` : sql``;
  const contractFilter = a.contract ? sql`AND l.dims->>'contract' = ${a.contract}` : sql``;
  const res = await sql<{ contract: string; account_code: string; revenue: string; cost: string }>`
    SELECT l.dims->>'contract' AS contract, ${a.detail ? sql`l.account_code` : sql`''`} AS account_code,
           SUM(CASE WHEN left(l.account_code, 1) IN ('5', '7') THEN l.credit - l.debit ELSE 0 END) AS revenue,
           SUM(CASE WHEN left(l.account_code, 1) IN ('6', '8') THEN l.debit - l.credit ELSE 0 END) AS cost
      FROM ledger_lines l
      JOIN ledger_entries e ON e.id = l.entry_id
     WHERE l.tenant_id = ${a.tenantId}
       AND l.posting_date BETWEEN ${a.from}::date AND ${a.to}::date
       AND COALESCE(l.dims->>'contract', '') <> '' AND left(l.account_code, 1) IN ('5', '6', '7', '8')
       AND e.doc_type <> 'closing'
       ${branchFilter} ${contractFilter}
     GROUP BY 1, 2
    HAVING SUM(l.debit) <> 0 OR SUM(l.credit) <> 0
     ORDER BY 1, 2`.execute(db);
  const contracts = await db.selectFrom('dimensions').select(['code', 'name', 'extra']).where('tenant_id', '=', a.tenantId).where('kind', '=', 'contract').execute();
  const info = new Map(contracts.map((c) => [c.code, c]));
  const partnerCodes = [...new Set(contracts.map((c) => String((c.extra as { partnerCode?: string })?.partnerCode ?? '')).filter(Boolean))];
  const partners = partnerCodes.length ? await db.selectFrom('partners').select(['code', 'name']).where('tenant_id', '=', a.tenantId).where('code', 'in', partnerCodes).execute() : [];
  const partnerName = new Map(partners.map((p) => [p.code, p.name]));
  const accounts = a.detail ? await db.selectFrom('accounts').select(['code', 'name']).where('tenant_id', '=', a.tenantId).execute() : [];
  const accName = new Map(accounts.map((x) => [x.code, x.name]));
  const totals = { revenue: 0, cost: 0 };
  const rows = res.rows.map((r) => {
    const c = info.get(r.contract);
    const extra = (c?.extra ?? {}) as { type?: string; partnerCode?: string; value?: number };
    const revenue = toNumber(r.revenue);
    const cost = toNumber(r.cost);
    totals.revenue += toCents(revenue);
    totals.cost += toCents(cost);
    return {
      contractCode: r.contract, contractName: c?.name ?? '', contractType: extra.type ?? '', partnerCode: extra.partnerCode ?? '', partnerName: partnerName.get(extra.partnerCode ?? '') ?? '',
      contractValue: Number(extra.value ?? 0), accountCode: r.account_code, accountName: accName.get(r.account_code) ?? '',
      revenue, cost, profit: fromCents(toCents(revenue) - toCents(cost)),
    };
  });
  return { rows, totals: { revenue: fromCents(totals.revenue), cost: fromCents(totals.cost), profit: fromCents(totals.revenue - totals.cost) } };
}
