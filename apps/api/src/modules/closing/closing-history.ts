/** Lịch sử kết chuyển, phát hiện kỳ đã kết chuyển nhưng số liệu nguồn thay đổi. */
import { type ClosingRule } from '@ketoan/contracts';
import { sql } from 'kysely';
import { db, toNumber, type Db } from '../../db/client.js';
import { Errors } from '../../core/errors.js';
import type { AuthContext } from '../../core/auth.js';
import { openingPrefixes, sourcePrefixes, periodRange, likes, docKeyOf, legacyKeysOf, type ClosingSources, type ClosingResidual, type StaleReason } from './closing-compute.js';
import { startsAny, loadRuleSet, RESULT_PREFIX } from './closing-rules.js';

/**
 * Các tháng trước kỳ (cùng năm) của chi nhánh còn số doanh thu, chi phí chưa kết chuyển: có tài khoản nguồn (trừ các
 * bước "lấy cả số dư đầu kỳ") phát sinh thuần khác 0 mà chưa có chứng từ kết chuyển hiệu lực. Trả về dạng YYYY-MM.
 */
export async function unclosedBefore(trx: Db, tenantId: string, branch: { id: string; code: string }, period: string, rules: ClosingRule[]): Promise<string[]> {
  const merged = openingPrefixes(rules);
  const prefixes = sourcePrefixes(rules).filter((p) => !startsAny(p, merged));
  const r = periodRange(period);
  if (!prefixes.length || r.from === r.yearStart) return [];
  const res = await sql<{ m: string }>`
    SELECT DISTINCT to_char(l.posting_date, 'YYYY-MM') AS m
      FROM ledger_lines l
      JOIN ledger_entries e ON e.id = l.entry_id
     WHERE l.tenant_id = ${tenantId} AND l.branch_id = ${branch.id}
       AND l.posting_date >= ${r.yearStart}::date AND l.posting_date < ${r.from}::date
       AND e.doc_type <> 'closing' AND l.account_code LIKE ANY(${likes(prefixes)}::text[])
     GROUP BY to_char(l.posting_date, 'YYYY-MM'), l.account_code
    HAVING SUM(l.debit - l.credit) <> 0`.execute(trx);
  const months = res.rows.map((x) => x.m).sort();
  if (!months.length) return [];
  const keys = months.flatMap((m) => [docKeyOf(branch.code, m), ...legacyKeysOf('closing', branch.code, m)]);
  const closed = await trx.selectFrom('accounting_events').select('doc_key').where('tenant_id', '=', tenantId).where('doc_key', 'in', keys).where('status', '=', 'posted').execute();
  const closedKeys = new Set(closed.map((c) => c.doc_key));
  return months.filter((m) => ![docKeyOf(branch.code, m), ...legacyKeysOf('closing', branch.code, m)].some((k) => closedKeys.has(k)));
}

export interface StoredPayload { kind?: string; period?: string; description?: string; profit?: number | null; rulesVersion?: number | null; rulesHash?: string; sources?: ClosingSources; residuals?: ClosingResidual[] }

/**
 * Chứng từ kết chuyển nào đã lỗi thời (so với thời điểm chốt số asOf):
 *   data    — có bút toán (trừ kết chuyển) mới ghi vào tài khoản nguồn trong kỳ: phiếu muộn, sửa, huỷ, tính lại giá vốn…;
 *   opening — số dư đầu của bước "lấy cả số dư đầu kỳ" (911) đổi: kỳ trước được kết chuyển lại / huỷ.
 * Bút toán trên sổ cái không bị sửa (sửa = đảo + ghi mới), nên chỉ cần xét các bút toán tạo sau asOf; chỉ tính là đổi khi
 * phần tạo thêm đó làm số thuần của một ô (tài khoản, đối tượng, khoản mục) khác 0 — ghi rồi huỷ, đảo rồi ghi lại cùng số thì không.
 * Ngoại lệ: tính giá vốn GHI ĐÈ số tiền lên dòng chờ giá vốn của bút toán cũ (migration 0059_dong_gia_von_cho), không tạo bút
 * toán mới — nhận biết qua nhật ký 'costing.fill' của (chi nhánh, kỳ) ghi sau asOf (chỉ ghi khi có dòng thực sự đổi số).
 */
async function staleByWatermark(trx: Db, tenantId: string, rules: ClosingRule[], runs: { id: string; branchId: string; branchCode: string; period: string; asOf: string }[]): Promise<Map<string, StaleReason[]>> {
  const out = new Map<string, StaleReason[]>();
  if (!runs.length) return out;
  const ranges = runs.map((r) => periodRange(r.period));
  const res = await sql<{ id: string; data_changed: boolean; opening_changed: boolean }>`
    WITH r AS (
      SELECT * FROM unnest(${runs.map((x) => x.id)}::bigint[], ${runs.map((x) => x.branchId)}::bigint[], ${ranges.map((x) => x.from)}::date[],
                           ${ranges.map((x) => x.to)}::date[], ${runs.map((x) => x.asOf)}::timestamptz[],
                           ${runs.map((x) => `${x.branchCode}:${x.period}`)}::text[]) AS r(id, branch_id, d_from, d_to, as_of, cost_key)
    )
    SELECT r.id::text AS id,
      EXISTS (SELECT 1 FROM audit_logs a
               WHERE a.tenant_id = ${tenantId} AND a.action = 'costing.fill' AND a.object_id = r.cost_key AND a.created_at > r.as_of)
      OR EXISTS (SELECT 1 FROM ledger_entries e JOIN ledger_lines l ON l.entry_id = e.id
               WHERE e.tenant_id = ${tenantId} AND e.created_at > r.as_of AND e.branch_id = r.branch_id
                 AND e.posting_date BETWEEN r.d_from AND r.d_to AND e.doc_type <> 'closing'
                 AND l.account_code LIKE ANY(${likes(sourcePrefixes(rules))}::text[])
               GROUP BY l.account_code, l.partner_id, l.dims->>'costItem' HAVING SUM(l.debit - l.credit) <> 0) AS data_changed,
      EXISTS (SELECT 1 FROM ledger_entries e JOIN ledger_lines l ON l.entry_id = e.id
               WHERE e.tenant_id = ${tenantId} AND e.created_at > r.as_of AND e.branch_id = r.branch_id
                 AND e.posting_date < r.d_from AND l.account_code LIKE ANY(${likes(openingPrefixes(rules))}::text[])
               GROUP BY l.account_code, l.partner_id, l.dims->>'costItem' HAVING SUM(l.debit - l.credit) <> 0) AS opening_changed
      FROM r`.execute(trx);
  for (const row of res.rows) {
    const reasons: StaleReason[] = [];
    if (row.data_changed) reasons.push('data');
    if (row.opening_changed) reasons.push('opening');
    out.set(row.id, reasons);
  }
  return out;
}

/** Các lần đã chạy, chứng từ nguồn, kiểm tra kỳ. */
export const closingHistory = {
  /** Các chứng từ kết chuyển của một năm (kể cả đã huỷ), kèm phiên bản quy tắc, tóm tắt nguồn và lý do lỗi thời. */
  /** Các lần kết chuyển: theo năm, hoặc theo khoảng ngày chứng từ (Từ ngày / Đến ngày như màn phần mềm cũ). */
  async listRuns(auth: AuthContext, q: { year?: number; from?: string; to?: string }) {
    const from = q.from ?? `${q.year ?? new Date().getFullYear()}-01-01`;
    const to = q.to ?? `${q.year ?? new Date().getFullYear()}-12-31`;
    const rows = await db
      .selectFrom('accounting_events as d')
      .innerJoin('branches as b', 'b.id', 'd.branch_id')
      // Người lập (cột User của phần mềm cũ): created_by dạng "user:<id>".
      .leftJoin('users as u', (j) => j.on(sql`'user:' || u.id::text`, '=', sql.ref('d.created_by')))
      .select(['d.id', 'd.doc_key', 'd.doc_no', 'd.doc_date', 'd.total', 'd.status', 'd.version', 'd.posted_at', 'd.received_at', 'd.payload', 'd.branch_id', 'd.created_by', 'b.code as branch_code', 'b.name as branch_name', 'u.full_name as created_by_name', 'u.email as created_by_email'])
      .where('d.tenant_id', '=', auth.tenantId)
      .where('d.doc_type', '=', 'closing')
      .where('d.doc_date', '>=', from)
      .where('d.doc_date', '<=', to)
      .orderBy('d.doc_date', 'desc')
      .orderBy('b.code')
      .execute();
    const ruleSet = await loadRuleSet(db, auth.tenantId);
    const watch = rows.flatMap((r) => {
      const p = r.payload as StoredPayload;
      return r.status === 'posted' && !p.kind && p.period && p.sources?.asOf ? [{ id: String(r.id), branchId: String(r.branch_id), branchCode: r.branch_code, period: p.period, asOf: p.sources.asOf }] : [];
    });
    const stale = await staleByWatermark(db, auth.tenantId, ruleSet.rules, watch);
    return rows.map((r) => {
      const p = r.payload as StoredPayload;
      const staleReasons: StaleReason[] = [...(stale.get(String(r.id)) ?? [])];
      if (r.status === 'posted' && !p.kind && p.rulesHash && p.rulesHash !== ruleSet.hash) staleReasons.push('rules');
      return {
        id: r.id, docKey: r.doc_key, docNo: r.doc_no, docDate: r.doc_date, period: p.period ?? '', kind: p.kind ?? 'month',
        branchCode: r.branch_code, branchName: r.branch_name, total: toNumber(r.total), profit: p.profit ?? null, status: r.status, version: r.version, postedAt: r.posted_at,
        rulesVersion: p.rulesVersion ?? null, sources: p.sources ?? null, residuals: p.residuals ?? [], staleReasons,
        createdBy: r.created_by_name || r.created_by_email || r.created_by, description: p.description ?? '',
      };
    });
  },

  /**
   * Bút toán nguồn của một lần kết chuyển: các bút toán (trừ kết chuyển) trong kỳ của chi nhánh, có dòng vào tài khoản
   * bắt đầu bằng `account`, tạo không muộn hơn thời điểm chốt số. Phân trang 200 dòng.
   */
  async runSources(auth: AuthContext, id: string, q: { account: string; page: number }) {
    const d = await db.selectFrom('accounting_events').select(['id', 'branch_id', 'payload', 'doc_type']).where('tenant_id', '=', auth.tenantId).where('id', '=', id).executeTakeFirst();
    if (!d || d.doc_type !== 'closing') throw Errors.notFound('chứng từ kết chuyển');
    const p = d.payload as StoredPayload;
    if (!p.period || !p.sources?.asOf) throw Errors.validation('Chứng từ kết chuyển này ghi trước khi có lưu vết nguồn; kết chuyển lại để xem nguồn');
    const r = periodRange(p.period);
    const pageSize = 200;
    const res = await sql<{ entry_id: string; event_id: string | null; entry_no: string; doc_no: string; doc_type: string; posting_date: string; description: string; debit: string; credit: string; n: string }>`
      SELECT e.id AS entry_id, e.event_id, e.entry_no, e.doc_no, e.doc_type, e.posting_date, e.description,
             SUM(l.debit) AS debit, SUM(l.credit) AS credit, COUNT(*) OVER () AS n
        FROM ledger_lines l JOIN ledger_entries e ON e.id = l.entry_id
       WHERE l.tenant_id = ${auth.tenantId} AND l.branch_id = ${d.branch_id} AND l.posting_date BETWEEN ${r.from}::date AND ${r.to}::date
         AND e.doc_type <> 'closing' AND e.created_at <= ${p.sources.asOf}::timestamptz AND l.account_code LIKE ${q.account + '%'}
       GROUP BY e.id
       ORDER BY e.posting_date, e.entry_no
       LIMIT ${pageSize} OFFSET ${(q.page - 1) * pageSize}`.execute(db);
    return {
      total: Number(res.rows[0]?.n ?? 0), page: q.page, pageSize,
      rows: res.rows.map((x) => ({ entryId: x.entry_id, eventId: x.event_id, entryNo: x.entry_no, docNo: x.doc_no, docType: x.doc_type, postingDate: x.posting_date, description: x.description, debit: toNumber(x.debit), credit: toNumber(x.credit) })),
    };
  },

  /**
   * Bảng kiểm khoá kỳ: chi nhánh có kết chuyển của kỳ đã lỗi thời; chi nhánh đã kết chuyển mà doanh thu, chi phí, 911
   * còn số dư cuối kỳ.
   */
  async periodChecks(tenantId: string, period: string) {
    const r = periodRange(period);
    const ruleSet = await loadRuleSet(db, tenantId);
    const runs = await sql<{ id: string; branch_id: string; code: string; payload: StoredPayload }>`
      SELECT d.id::text AS id, d.branch_id::text AS branch_id, br.code, d.payload
        FROM accounting_events d JOIN branches br ON br.id = d.branch_id
       WHERE d.tenant_id = ${tenantId} AND d.doc_type = 'closing' AND d.status = 'posted'
         AND d.payload->>'kind' IS NULL AND d.payload->>'period' = ${period}
       ORDER BY br.code`.execute(db);
    const watch = runs.rows.flatMap((x) => (x.payload.sources?.asOf ? [{ id: x.id, branchId: x.branch_id, branchCode: x.code, period, asOf: x.payload.sources.asOf }] : []));
    const stale = await staleByWatermark(db, tenantId, ruleSet.rules, watch);
    const staleBranches = runs.rows.filter((x) => (stale.get(x.id)?.length ?? 0) > 0 || (x.payload.rulesHash && x.payload.rulesHash !== ruleSet.hash)).map((x) => x.code);
    const residual = await sql<{ code: string; account_code: string; bal: string }>`
      SELECT br.code, l.account_code, SUM(l.debit - l.credit) AS bal
        FROM ledger_lines l JOIN branches br ON br.id = l.branch_id
       WHERE l.tenant_id = ${tenantId} AND l.posting_date <= ${r.to}::date
         AND l.account_code LIKE ANY(${likes(['5', '6', '7', '8', RESULT_PREFIX])}::text[])
         AND l.branch_id = ANY(${runs.rows.map((x) => x.branch_id)}::bigint[])
       GROUP BY 1, 2 HAVING SUM(l.debit - l.credit) <> 0
       ORDER BY 1, 2`.execute(db);
    const byBranch = new Map<string, string[]>();
    for (const x of residual.rows) byBranch.set(x.code, [...(byBranch.get(x.code) ?? []), x.account_code]);
    return { staleBranches, residuals: [...byBranch].map(([branchCode, accounts]) => ({ branchCode, accounts })) };
  },
};
