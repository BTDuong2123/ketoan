/** Báo cáo lưu chuyển tiền tệ. */
import { fromCents, toCents } from '@ketoan/contracts';
import { sql } from 'kysely';
import { db, toNumber } from '../../db/client.js';
import { otherSide } from './ledger-sql.js';
import { type Scope, branchOf } from './journal-common.js';

/* ---------------------------------------------------------------------------
 * Báo cáo lưu chuyển tiền tệ (B03-DN, phương pháp trực tiếp, Thông tư 99/2025/TT-BTC)
 * ------------------------------------------------------------------------- */

interface CashFlowLine { code: string; name: string; bold?: boolean; formula?: string[] }

/** Chỉ tiêu theo mẫu B03-DN (phương pháp trực tiếp). Dòng có formula là dòng tổng. */
export const CASH_FLOW_LINES: CashFlowLine[] = [
  { code: 'I', name: 'I. Lưu chuyển tiền từ hoạt động kinh doanh', bold: true },
  { code: '01', name: '1. Tiền thu từ bán hàng, cung cấp dịch vụ và doanh thu khác' },
  { code: '02', name: '2. Tiền chi trả cho người cung cấp hàng hoá và dịch vụ' },
  { code: '03', name: '3. Tiền chi trả cho người lao động' },
  { code: '04', name: '4. Chi phí đi vay đã trả' },
  { code: '05', name: '5. Thuế thu nhập doanh nghiệp đã nộp' },
  { code: '06', name: '6. Tiền thu khác từ hoạt động kinh doanh' },
  { code: '07', name: '7. Tiền chi khác cho hoạt động kinh doanh' },
  { code: '20', name: 'Lưu chuyển tiền thuần từ hoạt động kinh doanh', bold: true, formula: ['01', '02', '03', '04', '05', '06', '07'] },
  { code: 'II', name: 'II. Lưu chuyển tiền từ hoạt động đầu tư', bold: true },
  { code: '21', name: '1. Tiền chi để mua sắm, xây dựng TSCĐ và các tài sản dài hạn khác' },
  { code: '22', name: '2. Tiền thu từ thanh lý, nhượng bán TSCĐ và các tài sản dài hạn khác' },
  { code: '23', name: '3. Tiền chi cho vay, mua các công cụ nợ của đơn vị khác' },
  { code: '24', name: '4. Tiền thu hồi cho vay, bán lại các công cụ nợ của đơn vị khác' },
  { code: '25', name: '5. Tiền chi đầu tư góp vốn vào đơn vị khác' },
  { code: '26', name: '6. Tiền thu hồi đầu tư góp vốn vào đơn vị khác' },
  { code: '27', name: '7. Tiền thu lãi cho vay, cổ tức và lợi nhuận được chia' },
  { code: '30', name: 'Lưu chuyển tiền thuần từ hoạt động đầu tư', bold: true, formula: ['21', '22', '23', '24', '25', '26', '27'] },
  { code: 'III', name: 'III. Lưu chuyển tiền từ hoạt động tài chính', bold: true },
  { code: '31', name: '1. Tiền thu từ phát hành cổ phiếu, nhận vốn góp của chủ sở hữu' },
  { code: '32', name: '2. Tiền trả lại vốn góp cho các chủ sở hữu, mua lại cổ phiếu' },
  { code: '33', name: '3. Tiền thu từ đi vay' },
  { code: '34', name: '4. Tiền trả nợ gốc vay' },
  { code: '35', name: '5. Tiền trả nợ gốc thuê tài chính' },
  { code: '36', name: '6. Cổ tức, lợi nhuận đã trả cho chủ sở hữu' },
  { code: '40', name: 'Lưu chuyển tiền thuần từ hoạt động tài chính', bold: true, formula: ['31', '32', '33', '34', '35', '36'] },
  { code: '50', name: 'Lưu chuyển tiền thuần trong kỳ (50 = 20 + 30 + 40)', bold: true, formula: ['20', '30', '40'] },
  { code: '60', name: 'Tiền và tương đương tiền đầu kỳ', bold: true },
  { code: '61', name: 'Ảnh hưởng của thay đổi tỷ giá hối đoái quy đổi ngoại tệ' },
  { code: '70', name: 'Tiền và tương đương tiền cuối kỳ (70 = 50 + 60 + 61)', bold: true, formula: ['50', '60', '61'] },
];

const LEAF_CODES = new Set(CASH_FLOW_LINES.filter((l) => !l.formula && /^\d+$/.test(l.code) && l.code !== '60').map((l) => l.code));

/**
 * Khi dòng tiền chưa được gán mã chỉ tiêu (trên dòng phiếu hoặc trên lý do), đoán theo tài khoản đối ứng.
 * Tiền vào (Nợ TK tiền) và tiền ra (Có TK tiền) xét riêng; không nhận ra thì "thu khác" / "chi khác".
 */
export function guessCashFlowCode(direction: 'in' | 'out', counter: string): string {
  const s = (...p: string[]) => p.some((x) => counter.startsWith(x));
  if (direction === 'in') {
    if (s('511', '3331', '131', '33311')) return '01';
    if (s('515')) return '27';
    if (s('341')) return '33';
    if (s('411')) return '31';
    if (s('128', '1283', '228')) return '24';
    return '06';
  }
  if (s('331', '15', '1331', '621', '627')) return '02';
  if (s('334')) return '03';
  if (s('635')) return '04';
  if (s('3334')) return '05';
  if (s('211', '213', '241')) return '21';
  if (s('341')) return '34';
  if (s('421')) return '36';
  if (s('131')) return '01'; // trả lại tiền cho khách: giảm tiền thu bán hàng
  return '07';
}

/**
 * Số của chỉ tiêu = tổng (Nợ − Có) của các dòng tài khoản tiền (111, 112, 113) mang mã chỉ tiêu đó. Mã lấy theo thứ tự:
 * mã ghi trên dòng phiếu → mã lưu chuyển tiền tệ của lý do → đoán theo tài khoản đối ứng.
 * Dòng tiền chuyển giữa hai tài khoản tiền (rút tiền gửi về quỹ…) không vào báo cáo.
 * Tiền đầu kỳ = số dư các tài khoản tiền trước "từ ngày"; dòng kiểm tra so tiền cuối kỳ với số dư thật.
 */
export async function cashFlow(a: Scope) {
  // Tiền và tương đương tiền: các tài khoản 111, 112, 113.
  const isCashSql = sql`(l.account_code LIKE '111%' OR l.account_code LIKE '112%' OR l.account_code LIKE '113%')`;
  const isCounterCash = sql`(o.account_code LIKE '111%' OR o.account_code LIKE '112%' OR o.account_code LIKE '113%')`;

  const lines = await sql<{ debit: string; credit: string; code: string | null; reason_code: string | null; counter: string | null; counter_is_cash: boolean | null }>`
    SELECT l.debit, l.credit, l.dims->>'cashflow' AS code, e.reason_code,
           (SELECT o.account_code FROM ledger_lines o WHERE o.entry_id = l.entry_id AND o.pair_no = l.pair_no AND o.id <> l.id AND ${otherSide()} ORDER BY o.line_no LIMIT 1) AS counter,
           (SELECT bool_and(${isCounterCash}) FROM ledger_lines o WHERE o.entry_id = l.entry_id AND o.pair_no = l.pair_no AND o.id <> l.id AND ${otherSide()}) AS counter_is_cash
      FROM ledger_lines l
      JOIN ledger_entries e ON e.id = l.entry_id
     WHERE l.tenant_id = ${a.tenantId}
       AND l.posting_date BETWEEN ${a.from}::date AND ${a.to}::date
       AND ${isCashSql} AND e.doc_type <> 'opening' ${branchOf(a)}`.execute(db);
  const reasons = new Map((await db.selectFrom('posting_reasons').select(['code', 'cashflow_code']).where('tenant_id', '=', a.tenantId).execute()).map((r) => [r.code, r.cashflow_code]));

  const values = new Map<string, number>();
  let guessed = 0;
  for (const l of lines.rows) {
    const net = toCents(toNumber(l.debit)) - toCents(toNumber(l.credit));
    if (!net) continue;
    let code = l.code || (l.reason_code ? reasons.get(l.reason_code) : null) || null;
    if (!code) {
      if (l.counter_is_cash) continue; // chuyển tiền nội bộ giữa các tài khoản tiền
      code = guessCashFlowCode(net > 0 ? 'in' : 'out', l.counter ?? '');
      guessed += Math.abs(net);
    }
    if (!LEAF_CODES.has(code)) code = net > 0 ? '06' : '07';
    values.set(code, (values.get(code) ?? 0) + net);
  }

  // Tiền đầu kỳ và tiền cuối kỳ thật (để kiểm tra).
  const isCashBal = sql`(g.account_code LIKE '111%' OR g.account_code LIKE '112%' OR g.account_code LIKE '113%')`;
  const bal = await sql<{ opening: string; closing: string }>`
    SELECT COALESCE(SUM(CASE WHEN g.posting_date < ${a.from}::date THEN g.debit - g.credit ELSE 0 END), 0) AS opening,
           COALESCE(SUM(g.debit - g.credit), 0) AS closing
      FROM ledger_balances_daily g
     WHERE g.tenant_id = ${a.tenantId} AND g.posting_date <= ${a.to}::date AND ${isCashBal}
       ${a.branchIds ? sql`AND g.branch_id = ANY(${a.branchIds}::bigint[])` : sql``}`.execute(db);
  // Số dư đầu nhập trong kỳ (phiếu số dư đầu kỳ) cũng là tiền đầu kỳ, không phải dòng tiền.
  const openingInPeriod = await sql<{ net: string }>`
    SELECT COALESCE(SUM(l.debit - l.credit), 0) AS net
      FROM ledger_lines l JOIN ledger_entries e ON e.id = l.entry_id
     WHERE l.tenant_id = ${a.tenantId} AND e.doc_type = 'opening'
       AND l.posting_date BETWEEN ${a.from}::date AND ${a.to}::date AND ${isCashSql} ${branchOf(a)}`.execute(db);
  values.set('60', toCents(toNumber(bal.rows[0]!.opening)) + toCents(toNumber(openingInPeriod.rows[0]!.net)));
  values.set('61', values.get('61') ?? 0);
  for (const l of CASH_FLOW_LINES) if (l.formula) values.set(l.code, l.formula.reduce((s, c) => s + (values.get(c) ?? 0), 0));
  const actualClosing = toCents(toNumber(bal.rows[0]!.closing));

  return {
    rows: CASH_FLOW_LINES.map((l) => ({ code: /^\d+$/.test(l.code) ? l.code : '', name: l.name, bold: Boolean(l.bold), value: /^\d+$/.test(l.code) ? fromCents(values.get(l.code) ?? 0) : null })),
    check: { closing: fromCents(values.get('70') ?? 0), actualClosing: fromCents(actualClosing), difference: fromCents((values.get('70') ?? 0) - actualClosing) },
    guessedAmount: fromCents(guessed),
  };
}
