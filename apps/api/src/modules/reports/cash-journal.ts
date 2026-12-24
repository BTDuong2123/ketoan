/** Nhật ký thu, chi tiền. */
import { fromCents, toCents } from '@ketoan/contracts';
import { sql } from 'kysely';
import { db, toNumber } from '../../db/client.js';
import { otherSide } from './ledger-sql.js';
import { type Scope, ACTIVE, branchOf } from './journal-common.js';

/* ---------------------------------------------------------------------------
 * Sổ nhật ký thu tiền / chi tiền (S03a1)
 * ------------------------------------------------------------------------- */

/** Năm cột tài khoản đối ứng mặc định khi người dùng không chọn. */
export const CASH_JOURNAL_DEFAULTS = {
  in: ['511', '3331', '131', '112', '1388'],
  out: ['331', '1331', '642', '641', '112'],
};

/**
 * Sổ thu lấy các dòng tiền có số Nợ, sổ chi lấy các dòng có số Có. Mỗi dòng: tổng tiền, rồi số tiền nằm ở
 * cột có tài khoản đối ứng khớp đầu số (cột 1 → 5, cột đầu tiên khớp được chọn); không khớp cột nào thì vào
 * cột "tài khoản khác" kèm số tài khoản. Không có số dư đầu kỳ, cuối kỳ.
 */
export async function cashJournal(a: Scope & { accountPrefix: string; direction: 'in' | 'out'; columns: string[] }) {
  const columns = (a.columns.length ? a.columns : CASH_JOURNAL_DEFAULTS[a.direction]).slice(0, 5);
  const side = a.direction === 'in' ? sql`l.debit <> 0` : sql`l.credit <> 0`;
  const res = await sql<{ entry_id: string; posting_date: string; doc_no: string; doc_type: string; description: string; partner_code: string | null; partner_name: string | null; branch_code: string; amount: string; counter: string | null }>`
    SELECT l.entry_id, l.posting_date::text AS posting_date, e.doc_no, e.doc_type,
           COALESCE(NULLIF(l.description, ''), e.description) AS description,
           p.code AS partner_code, p.name AS partner_name, br.code AS branch_code,
           CASE WHEN l.debit <> 0 THEN l.debit ELSE l.credit END AS amount,
           (SELECT o.account_code FROM ledger_lines o
             WHERE o.entry_id = l.entry_id AND o.pair_no = l.pair_no AND o.id <> l.id AND ${otherSide()} AND o.account_code <> l.account_code
             ORDER BY o.line_no LIMIT 1) AS counter
      FROM ledger_lines l
      JOIN ledger_entries e ON e.id = l.entry_id
      JOIN branches br ON br.id = l.branch_id
      LEFT JOIN partners p ON p.id = COALESCE(l.partner_id, e.partner_id)
     WHERE l.tenant_id = ${a.tenantId}
       AND l.account_code LIKE ${a.accountPrefix + '%'}
       AND l.posting_date BETWEEN ${a.from}::date AND ${a.to}::date
       AND ${side} AND ${ACTIVE} ${branchOf(a)}
     ORDER BY l.posting_date, e.entry_no, l.line_no`.execute(db);

  const totals = { amount: 0, cells: columns.map(() => 0), other: 0 };
  const rows = res.rows.map((r) => {
    const amount = toCents(toNumber(r.amount));
    const counter = r.counter ?? '';
    const col = columns.findIndex((c) => counter.startsWith(c));
    const cells = columns.map((_, i) => (i === col ? amount : 0));
    const other = col < 0 ? amount : 0;
    totals.amount += amount;
    cells.forEach((v, i) => (totals.cells[i]! += v));
    totals.other += other;
    return {
      entryId: r.entry_id, postingDate: r.posting_date, docNo: r.doc_no, docType: r.doc_type, description: r.description,
      partnerCode: r.partner_code, partnerName: r.partner_name, branchCode: r.branch_code, counterAccount: counter,
      amount: fromCents(amount), cells: cells.map(fromCents), other: fromCents(other), otherAccount: col < 0 ? counter : '',
    };
  });
  return {
    direction: a.direction,
    columns,
    rows,
    totals: { amount: fromCents(totals.amount), cells: totals.cells.map(fromCents), other: fromCents(totals.other) },
    truncated: false,
  };
}
