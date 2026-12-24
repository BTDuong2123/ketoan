/** Tính bút toán kết chuyển từ số phát sinh trong kỳ và dấu vân tay số liệu nguồn. */
import { fromCents, toCents, type ClosingMode, type ClosingRule } from '@ketoan/contracts';
import { sql } from 'kysely';
import { toNumber, type Db } from '../../db/client.js';
import { Errors } from '../../core/errors.js';
import type { Account } from '../../db/types.js';
import { RESULT_PREFIX, sha256, startsAny, PROFIT_PREFIX, isProfitLossAccount } from './closing-rules.js';
import { tracksPartner } from './closing-common.js';

export { tracksPartner, periodRange } from './closing-common.js';

export interface ClosingLine {
  debitAccount: string;
  creditAccount: string;
  amount: number;
  description: string;
  partnerId: string | null;
  /** Khoản mục, phòng ban, hợp đồng của tài khoản nguồn (giữ nguyên khi kết chuyển, như phần mềm cũ). */
  costItem: string;
  department: string;
  contract: string;
  /** Bước kết chuyển sinh ra dòng: kiểu (Bên Nợ / Bên Có / tự xác định) và "kết chuyển số dư cuối" (cột Kiểu, Số dư cuối kỳ của phần mềm cũ). */
  mode: ClosingMode;
  includeOpening: boolean;
}

/** Tài khoản doanh thu, chi phí, 911 còn số dư sau kết chuyển (balance: Nợ dương, Có âm). */
export interface ClosingResidual {
  account: string;
  balance: number;
  /** no-rule: không có bước kết chuyển nào cho tài khoản này; prior-period: số dư từ trước kỳ (kỳ trước chưa kết chuyển, số dư đầu…). */
  reason: 'no-rule' | 'prior-period';
}

/** Dấu vân tay số liệu nguồn của một lần kết chuyển: truy vết và phát hiện số liệu đổi sau khi kết chuyển. */
export interface ClosingSources {
  /** Thời điểm chốt số (giờ máy chủ CSDL). Bút toán nguồn = bút toán trong kỳ, tạo không muộn hơn thời điểm này. */
  asOf: string;
  entryCount: number;
  fingerprint: string;
  openingFingerprint: string;
  byAccount: { account: string; debit: number; credit: number }[];
}

export type StaleReason = 'data' | 'opening' | 'rules';

export interface ClosingPreview {
  branchCode: string;
  branchName: string;
  lines: ClosingLine[];
  total: number;
  /** Lãi (+) hoặc lỗ (−) của kỳ theo bước kết chuyển sang tài khoản lợi nhuận; null nếu không có bước đó. */
  profit: number | null;
  /** Đã có chứng từ kết chuyển đang hiệu lực cho (chi nhánh, kỳ) này. */
  alreadyClosed: boolean;
  /** Chứng từ kết chuyển đang có đã lỗi thời: số liệu kỳ / số dư đầu 911 / bộ quy tắc đổi sau khi kết chuyển. */
  staleReasons: StaleReason[];
  /** Các tháng trước (cùng năm) còn số chưa kết chuyển: phải kết chuyển các tháng đó trước. */
  blockers: string[];
  /** Tài khoản doanh thu, chi phí sẽ còn số dư sau khi kết chuyển. */
  residuals: ClosingResidual[];
}

export interface ClosingRunResult {
  branchCode: string;
  period: string;
  /** blocked: tháng trước chưa kết chuyển (blockers), không ghi gì; error: lỗi khi kết chuyển lại dây chuyền. */
  status: 'posted' | 'empty' | 'blocked' | 'error';
  docNo?: string;
  lines: number;
  total: number;
  profit: number | null;
  residuals: ClosingResidual[];
  blockers?: string[];
  /** Kết chuyển lại theo dây chuyền (tháng sau của tháng vừa kết chuyển). */
  cascaded?: boolean;
  message?: string;
}

const NO_PARTNER = '';
export const monthLabel = (period: string) => `${period.slice(5, 7)}/${period.slice(0, 4)}`;
export const docKeyOf = (branchCode: string, period: string) => `closing:${branchCode}:${period}`;

/** Khoá chứng từ thời còn hai sổ (internal, tax): closing:<sổ>:<chi nhánh>:<kỳ>, closing-year:<sổ>:<chi nhánh>:<năm>. */
export const legacyKeysOf = (prefix: 'closing' | 'closing-year', branchCode: string, period: string) => ['internal', 'tax'].map((x) => `${prefix}:${x}:${branchCode}:${period}`);

export const likes = (prefixes: string[]) => [...new Set(prefixes)].map((x) => `${x}%`);
interface TurnoverRow { account_code: string; partner_id: string | null; cost_item: string; department: string; contract: string; debit: string; credit: string }

/** Phát sinh trong kỳ theo (tài khoản, đối tượng, khoản mục), bỏ qua các bút toán kết chuyển. */
async function periodTurnover(trx: Db, a: { tenantId: string; branchId: string; from: string; to: string }) {
  const res = await sql<TurnoverRow>`
    SELECT l.account_code, l.partner_id, COALESCE(l.dims->>'costItem', '') AS cost_item, COALESCE(l.dims->>'department', '') AS department,
           COALESCE(l.dims->>'contract', '') AS contract, SUM(l.debit) AS debit, SUM(l.credit) AS credit
      FROM ledger_lines l
      JOIN ledger_entries e ON e.id = l.entry_id
     WHERE l.tenant_id = ${a.tenantId} AND l.branch_id = ${a.branchId}
       AND l.posting_date BETWEEN ${a.from}::date AND ${a.to}::date
       AND e.doc_type <> 'closing'
     GROUP BY 1, 2, 3, 4, 5`.execute(trx);
  return res.rows;
}

/** Số dư (Nợ, Có) trước kỳ của các tài khoản theo đầu số, theo (tài khoản, đối tượng, khoản mục). */
async function openingOf(trx: Db, a: { tenantId: string; branchId: string; from: string; prefixes: string[] }): Promise<TurnoverRow[]> {
  if (!a.prefixes.length) return [];
  const res = await sql<TurnoverRow>`
    SELECT l.account_code, l.partner_id, COALESCE(l.dims->>'costItem', '') AS cost_item, COALESCE(l.dims->>'department', '') AS department,
           COALESCE(l.dims->>'contract', '') AS contract, SUM(l.debit) AS debit, SUM(l.credit) AS credit
      FROM ledger_lines l
     WHERE l.tenant_id = ${a.tenantId} AND l.branch_id = ${a.branchId}
       AND l.posting_date < ${a.from}::date AND l.account_code LIKE ANY(${likes(a.prefixes)}::text[])
     GROUP BY 1, 2, 3, 4, 5`.execute(trx);
  return res.rows;
}

/** Đầu số nguồn của các bước đang áp dụng; riêng các bước "lấy cả số dư đầu kỳ". */
export const sourcePrefixes = (rules: ClosingRule[]) => rules.filter((r) => r.isActive).map((r) => r.fromAccount);

export const openingPrefixes = (rules: ClosingRule[]) => rules.filter((r) => r.isActive && r.includeOpening).map((r) => r.fromAccount);

/** Phát sinh của kỳ + số dư đầu của các bước có "lấy cả số dư đầu kỳ" + số dư đầu của loại 5–8 (để báo số còn lại). */
export async function closingInputs(trx: Db, rules: ClosingRule[], a: { tenantId: string; branchId: string; from: string; to: string }) {
  const turnover = await periodTurnover(trx, a);
  const opening = await openingOf(trx, { ...a, prefixes: openingPrefixes(rules) });
  const profitLossOpening = await openingOf(trx, { ...a, prefixes: ['5', '6', '7', '8', RESULT_PREFIX] });
  return { turnover, opening, profitLossOpening };
}

type ClosingInputs = Awaited<ReturnType<typeof closingInputs>>;

/** Dấu vân tay theo số thuần (Nợ − Có) từng ô: đảo rồi ghi lại cùng số, hay phiếu ghi rồi huỷ, không làm đổi dấu vân tay. */
const fingerprintOf = (rows: TurnoverRow[]) => {
  const net = new Map<string, number>();
  for (const t of rows) {
    const key = `${t.account_code}|${t.partner_id ?? NO_PARTNER}|${t.cost_item}`;
    net.set(key, (net.get(key) ?? 0) + toCents(toNumber(t.debit)) - toCents(toNumber(t.credit)));
  }
  return sha256([...net].filter(([, v]) => v !== 0).map(([k, v]) => `${k}|${v}`).sort().join('\n'));
};

/** Dấu vân tay: phát sinh trong kỳ của các tài khoản nguồn + số dư đầu của các bước "lấy cả số dư đầu kỳ". */
export function sourceFingerprints(rules: ClosingRule[], inputs: ClosingInputs) {
  const src = sourcePrefixes(rules);
  const rows = inputs.turnover.filter((t) => startsAny(t.account_code, src));
  const byAccount = new Map<string, { d: number; c: number }>();
  for (const t of rows) {
    const cur = byAccount.get(t.account_code) ?? { d: 0, c: 0 };
    cur.d += toCents(toNumber(t.debit));
    cur.c += toCents(toNumber(t.credit));
    byAccount.set(t.account_code, cur);
  }
  return {
    fingerprint: fingerprintOf(rows),
    openingFingerprint: fingerprintOf(inputs.opening),
    byAccount: [...byAccount].filter(([, v]) => v.d || v.c).sort(([x], [y]) => (x < y ? -1 : 1)).map(([account, v]) => ({ account, debit: fromCents(v.d), credit: fromCents(v.c) })),
  };
}

/** Tính các dòng kết chuyển của một chi nhánh (chưa ghi gì). */
export function compute(rules: ClosingRule[], inputs: ClosingInputs, accounts: Map<string, Account>, label: string) {
  const tracks = (code: string) => tracksPartner(accounts.get(code));
  // Số đang có của từng (tài khoản, đối tượng, khoản mục), tính bằng xu: cập nhật dần qua các bước.
  // Chiều phân tích giữ nguyên khi kết chuyển: khoản mục, phòng ban, hợp đồng.
  type Dims = { costItem: string; department: string; contract: string };
  type Cell = { account: string; partnerId: string | null; dims: Dims; d: number; c: number };
  const dimsOf = (t: TurnoverRow): Dims => ({ costItem: t.cost_item, department: t.department, contract: t.contract });
  const keyOf = (account: string, partnerId: string | null, dims: Dims) => `${account}|${partnerId ?? NO_PARTNER}|${dims.costItem}|${dims.department}|${dims.contract}`;
  const state = new Map<string, Cell>();
  const bump = (account: string, partnerId: string | null, dims: Dims, d: number, c: number) => {
    const pid = tracks(account) ? partnerId : null;
    const key = keyOf(account, pid, dims);
    const cur = state.get(key) ?? { account, partnerId: pid, dims, d: 0, c: 0 };
    cur.d += d;
    cur.c += c;
    state.set(key, cur);
  };
  for (const t of inputs.turnover) bump(t.account_code, t.partner_id, dimsOf(t), toCents(toNumber(t.debit)), toCents(toNumber(t.credit)));
  // Số dư đầu kỳ chỉ dùng cho các bước có "lấy cả số dư đầu kỳ": giữ riêng, cộng vào khi tới bước đó.
  const opening = new Map<string, Cell>();
  for (const t of inputs.opening) {
    const pid = tracks(t.account_code) ? t.partner_id : null;
    const key = keyOf(t.account_code, pid, dimsOf(t));
    const cur = opening.get(key) ?? { account: t.account_code, partnerId: pid, dims: dimsOf(t), d: 0, c: 0 };
    cur.d += toCents(toNumber(t.debit));
    cur.c += toCents(toNumber(t.credit));
    opening.set(key, cur);
  }

  const lines: ClosingLine[] = [];
  let profit: number | null = null;
  const problems: string[] = [];
  for (const rule of rules.filter((r) => r.isActive)) {
    if (rule.includeOpening) {
      for (const [key, o] of opening) {
        if (!o.account.startsWith(rule.fromAccount)) continue;
        bump(o.account, o.partnerId, o.dims, o.d, o.c);
        opening.delete(key);
      }
    }
    const target = accounts.get(rule.toAccount);
    const sources = [...state.values()].filter((s) => s.account.startsWith(rule.fromAccount) && s.account !== rule.toAccount).sort((x, y) => x.account.localeCompare(y.account));
    let ruleNet = 0;
    for (const s of sources) {
      // net > 0: tài khoản nguồn đang nghiêng về bên cần kết chuyển.
      const net = rule.mode === 'debit' ? s.d - s.c : s.c - s.d;
      if (net === 0) continue;
      if (!target) { problems.push(`Tài khoản kết chuyển ${rule.toAccount} không có trong danh mục`); break; }
      if (!target.is_posting) { problems.push(`Tài khoản kết chuyển ${rule.toAccount} là tài khoản tổng hợp, hãy khai tài khoản chi tiết`); break; }
      if (tracks(rule.toAccount)) { problems.push(`Tài khoản kết chuyển ${rule.toAccount} đang theo dõi đối tượng, không dùng làm tài khoản đích được`); break; }
      // Nguồn nghiêng bên Nợ (chi phí) → ghi Có nguồn; nghiêng bên Có (doanh thu) → ghi Nợ nguồn.
      const sourceIsDebitSide = rule.mode === 'debit' ? net > 0 : net < 0;
      const amount = Math.abs(net);
      const [debitAccount, creditAccount] = sourceIsDebitSide ? [rule.toAccount, s.account] : [s.account, rule.toAccount];
      lines.push({
        debitAccount, creditAccount, amount: fromCents(amount), description: `${rule.description || 'Kết chuyển'} ${label}`, partnerId: s.partnerId,
        costItem: s.dims.costItem, department: s.dims.department, contract: s.dims.contract, mode: rule.mode, includeOpening: rule.includeOpening,
      });
      if (sourceIsDebitSide) { bump(s.account, s.partnerId, s.dims, 0, amount); bump(rule.toAccount, null, s.dims, amount, 0); }
      else { bump(s.account, s.partnerId, s.dims, amount, 0); bump(rule.toAccount, null, s.dims, 0, amount); }
      ruleNet += rule.mode === 'debit' ? -net : net;
    }
    if (rule.toAccount.startsWith(PROFIT_PREFIX)) profit = fromCents(ruleNet);
  }
  if (problems.length) throw Errors.posting('Danh sách bút toán kết chuyển chưa đúng', [...new Set(problems)]);

  // Số còn lại của doanh thu, chi phí, 911 sau kết chuyển = số trong kỳ còn lại + số dư đầu (trừ phần đã cộng ở bước "lấy số dư đầu").
  const net = new Map<string, number>();
  const add = (account: string, cents: number) => net.set(account, (net.get(account) ?? 0) + cents);
  for (const s of state.values()) if (isProfitLossAccount(s.account)) add(s.account, s.d - s.c);
  const merged = openingPrefixes(rules);
  for (const t of inputs.profitLossOpening) if (!startsAny(t.account_code, merged)) add(t.account_code, toCents(toNumber(t.debit)) - toCents(toNumber(t.credit)));
  const residuals = residualsOf([...net].map(([account, cents]) => ({ account, cents })), rules);

  return { lines, profit, total: fromCents(lines.reduce((s, l) => s + toCents(l.amount), 0)), residuals };
}

function residualsOf(rows: { account: string; cents: number }[], rules: ClosingRule[]): ClosingResidual[] {
  const src = sourcePrefixes(rules);
  return rows
    .filter((r) => r.cents !== 0)
    .sort((x, y) => (x.account < y.account ? -1 : 1))
    .map((r) => ({ account: r.account, balance: fromCents(r.cents), reason: startsAny(r.account, src) ? 'prior-period' as const : 'no-rule' as const }));
}

/** Số dư thực trên sổ cái đến cuối kỳ của doanh thu, chi phí, 911 (sau khi ghi kết chuyển). */
export async function actualResiduals(trx: Db, rules: ClosingRule[], a: { tenantId: string; branchId: string; to: string }): Promise<ClosingResidual[]> {
  const res = await sql<{ account_code: string; bal: string }>`
    SELECT l.account_code, SUM(l.debit - l.credit) AS bal
      FROM ledger_lines l
     WHERE l.tenant_id = ${a.tenantId} AND l.branch_id = ${a.branchId}
       AND l.posting_date <= ${a.to}::date AND l.account_code LIKE ANY(${likes(['5', '6', '7', '8', RESULT_PREFIX])}::text[])
     GROUP BY 1 HAVING SUM(l.debit - l.credit) <> 0`.execute(trx);
  return residualsOf(res.rows.map((r) => ({ account: r.account_code, cents: toCents(toNumber(r.bal)) })), rules);
}
