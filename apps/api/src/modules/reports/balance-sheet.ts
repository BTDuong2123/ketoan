/**
 * Báo cáo tình hình tài chính (mẫu B01-DN theo Thông tư 99/2025/TT-BTC; trước đây gọi là Bảng cân đối kế toán).
 *
 * Cách tính:
 *  - Lấy số dư (Nợ − Có) của từng (tài khoản chi tiết, đối tượng) tới hết một ngày, gồm cả bút toán kết chuyển.
 *  - Mỗi chỉ tiêu "lấy số" khai danh sách đầu số tài khoản và cách lấy (kind):
 *        debit            số dư Nợ thuần của nhóm tài khoản (Nợ − Có)            → tài sản
 *        credit           số dư Có thuần (Có − Nợ)                                → nguồn vốn
 *        contra           tài khoản điều chỉnh giảm tài sản (hao mòn, dự phòng): ghi ÂM số dư Có
 *        debitByPartner   tài khoản lưỡng tính: cộng các số dư NỢ của từng đối tượng (không bù trừ)
 *        creditByPartner  tài khoản lưỡng tính: cộng các số dư CÓ của từng đối tượng
 *    Tài khoản lưỡng tính (131, 331, 333, 138…) vì thế lên cả hai phía: dư Nợ ở tài sản, dư Có ở nguồn vốn.
 *  - Chỉ tiêu "công thức" cộng trừ các chỉ tiêu khác theo mã số.
 *  - Lãi lỗ CHƯA kết chuyển (số dư các tài khoản đầu 5–9) được cộng vào chỉ tiêu 420b để bảng vẫn cân
 *    khi xem giữa kỳ; báo cáo trả riêng con số này để giao diện nhắc người dùng.
 *  - Ngắn hạn / dài hạn (xem cả bảng TERM_MAP):
 *      * 242: 2421 lên chỉ tiêu 161, 2422 lên 271; phần chờ phân bổ theo dõi trên thẻ công cụ / chi phí trả trước
 *        được tách lại theo lịch phân bổ: phần phân bổ trong 12 tháng tới là ngắn hạn, phần sau đó là dài hạn.
 *      * Phải thu, phải trả, vay…: số dư mặc định là ngắn hạn; phần dài hạn kế toán khai ở màn "Phân loại dài hạn"
 *        (bảng long_term_balances, theo ngày lập báo cáo) được chuyển từ chỉ tiêu ngắn hạn sang dài hạn tương ứng.
 *      Chỉ áp dụng khi xem cả đơn vị (không lọc chi nhánh).
 *
 * Muốn đổi chỉ tiêu: sửa bảng BALANCE_SHEET_LINES (thứ tự là thứ tự in).
 */
import { fromCents, toCents } from '@ketoan/contracts';
import { sql } from 'kysely';
import { db, toNumber, type Db } from '../../db/client.js';
import { type LineDef, BALANCE_SHEET_LINES } from './balance-sheet-lines.js';

export { BALANCE_SHEET_LINES } from './balance-sheet-lines.js';

export interface Bal { account: string; partnerId: string; net: number }

/**
 * Cặp chỉ tiêu ngắn hạn → dài hạn của từng nhóm tài khoản. Tài khoản lưỡng tính (131, 331, 138…) có hai cặp:
 * dư Nợ (phía tài sản) và dư Có (phía nguồn vốn). Khớp theo đầu số dài nhất.
 */
export const TERM_MAP: { prefix: string; asset?: [string, string]; liability?: [string, string]; label: string }[] = [
  { prefix: '131', asset: ['131', '211'], liability: ['312', '332'], label: 'Phải thu khách hàng / người mua trả tiền trước' },
  { prefix: '331', asset: ['132', '212'], liability: ['311', '331'], label: 'Phải trả người bán / trả trước cho người bán' },
  { prefix: '1368', asset: ['133', '214'], liability: ['317', '336'], label: 'Phải thu, phải trả nội bộ' },
  { prefix: '336', asset: ['133', '214'], liability: ['317', '336'], label: 'Phải thu, phải trả nội bộ' },
  { prefix: '138', asset: ['135', '215'], liability: ['320', '338'], label: 'Phải thu, phải trả khác' },
  { prefix: '141', asset: ['135', '215'], label: 'Tạm ứng' },
  { prefix: '244', asset: ['135', '215'], liability: ['320', '338'], label: 'Ký quỹ, ký cược' },
  { prefix: '338', asset: ['135', '215'], liability: ['320', '338'], label: 'Phải thu, phải trả khác' },
  { prefix: '3387', liability: ['319', '337'], label: 'Doanh thu chờ phân bổ' },
  { prefix: '344', asset: ['135', '215'], liability: ['320', '338'], label: 'Nhận ký quỹ, ký cược' },
  { prefix: '333', liability: ['314', '333'], label: 'Thuế và các khoản phải nộp Nhà nước' },
  { prefix: '335', liability: ['316', '334'], label: 'Chi phí phải trả' },
  { prefix: '341', liability: ['321', '339'], label: 'Vay và nợ thuê tài chính (34112 vay dài hạn tự lên chỉ tiêu 339)' },
  { prefix: '3431', liability: ['321', '339'], label: 'Trái phiếu thường' },
  { prefix: '352', liability: ['322', '343'], label: 'Dự phòng phải trả' },
  { prefix: '128', asset: ['123', '265'], label: 'Đầu tư nắm giữ đến ngày đáo hạn' },
];

export const termRuleFor = (account: string) => TERM_MAP.filter((r) => account.startsWith(r.prefix)).sort((a, b) => b.prefix.length - a.prefix.length)[0];

/** Một lần chuyển số từ chỉ tiêu ngắn hạn sang dài hạn (hoặc ngược lại), tính bằng xu. */
export interface TermMove { account: string; partnerId: string | null; from: string; to: string; cents: number; requested: number; source: 'manual' | 'schedule'; note: string }

/** Số dư (Nợ − Có, tính bằng xu) theo (tài khoản, đối tượng) tới một mốc ngày. */
async function balancesAt(trx: Db, a: { tenantId: string; branchIds: string[] | null; date: string; inclusive: boolean }): Promise<Bal[]> {
  const branchFilter = a.branchIds ? sql`AND branch_id = ANY(${a.branchIds}::bigint[])` : sql``;
  const dateFilter = a.inclusive ? sql`posting_date <= ${a.date}::date` : sql`posting_date < ${a.date}::date`;
  const res = await sql<{ account_code: string; partner_id: string; net: string }>`
    SELECT account_code, partner_id, SUM(debit - credit) AS net
      FROM ledger_balances_daily
     WHERE tenant_id = ${a.tenantId} AND ${dateFilter} ${branchFilter}
     GROUP BY account_code, partner_id
    HAVING SUM(debit - credit) <> 0`.execute(trx);
  return res.rows.map((r) => ({ account: r.account_code, partnerId: r.partner_id, net: toCents(toNumber(r.net)) }));
}

const matches = (def: LineDef, account: string) => def.accounts!.some((p) => account.startsWith(p)) && !(def.exclude ?? []).some((p) => account.startsWith(p));

function evaluate(bals: Bal[], moves: TermMove[] = []) {
  // Lãi lỗ chưa kết chuyển: số dư Có thuần của các tài khoản doanh thu, chi phí, xác định kết quả (đầu 5–9).
  const unclosed = bals.filter((b) => /^[5-9]/.test(b.account)).reduce((s, b) => s - b.net, 0);
  const values = new Map<string, number>();
  const leaf = (def: LineDef): number => {
    const hit = bals.filter((b) => matches(def, b.account));
    let v = 0;
    switch (def.kind) {
      case 'debit': v = hit.reduce((s, b) => s + b.net, 0); break;
      case 'credit': v = hit.reduce((s, b) => s - b.net, 0); break;
      case 'contra': v = hit.reduce((s, b) => s + b.net, 0); break; // số dư Có → net âm → hiện âm
      case 'debitByPartner': v = hit.reduce((s, b) => s + (b.net > 0 ? b.net : 0), 0); break;
      case 'creditByPartner': v = hit.reduce((s, b) => s + (b.net < 0 ? -b.net : 0), 0); break;
    }
    return v + (def.addUnclosedProfit ? unclosed : 0);
  };
  for (const def of BALANCE_SHEET_LINES) if (def.kind) values.set(def.code, leaf(def));
  for (const m of moves) {
    values.set(m.from, (values.get(m.from) ?? 0) - m.cents);
    values.set(m.to, (values.get(m.to) ?? 0) + m.cents);
  }
  // Công thức lồng nhau nhiều cấp: lặp tới khi mọi dòng tính xong.
  const pending = BALANCE_SHEET_LINES.filter((d) => d.formula);
  for (let round = 0; round < 6 && pending.some((d) => !values.has(d.code)); round++) {
    for (const def of pending) {
      if (values.has(def.code) || def.formula!.some(([c]) => !values.has(c))) continue;
      values.set(def.code, def.formula!.reduce((s, [c, sign]) => s + sign * values.get(c)!, 0));
    }
  }
  // Tài khoản có số dư (đầu 1–4) mà không chỉ tiêu nào lấy: nguyên nhân thường gặp khi bảng không cân.
  const leaves = BALANCE_SHEET_LINES.filter((d) => d.kind);
  const unmapped = new Map<string, number>();
  for (const b of bals) {
    if (!/^[1-4]/.test(b.account) || leaves.some((d) => matches(d, b.account))) continue;
    unmapped.set(b.account, (unmapped.get(b.account) ?? 0) + b.net);
  }
  return { values, unclosed, unmapped: [...unmapped.entries()].filter(([, v]) => v !== 0).map(([account, v]) => ({ account, debit: fromCents(Math.max(v, 0)), credit: fromCents(Math.max(-v, 0)) })) };
}

/**
 * Các lần chuyển ngắn hạn → dài hạn tại một ngày: phần kế toán khai (long_term_balances) và lịch phân bổ của thẻ
 * công cụ dụng cụ, chi phí trả trước. Số chuyển không vượt số dư thực tế của tài khoản / đối tượng.
 */
export async function termMoves(trx: Db, a: { tenantId: string; date: string; bals: Bal[]; prepaid?: Map<string, { short: number; long: number }> }): Promise<TermMove[]> {
  const moves: TermMove[] = [];
  const rows = await trx
    .selectFrom('long_term_balances as l')
    .leftJoin('partners as p', 'p.id', 'l.partner_id')
    .select(['l.account_code', 'l.partner_id', 'l.amount', 'l.note', 'p.code as partner_code', 'p.name as partner_name'])
    .where('l.tenant_id', '=', a.tenantId)
    .where('l.as_of', '=', a.date)
    .execute();
  for (const r of rows) {
    const rule = termRuleFor(r.account_code);
    if (!rule) continue;
    const hit = a.bals.filter((b) => b.account.startsWith(r.account_code) && (!r.partner_id || b.partnerId === String(r.partner_id)));
    // Lưỡng tính: dư Nợ của từng đối tượng là tài sản, dư Có là nợ phải trả.
    const debit = hit.reduce((s, b) => s + (b.net > 0 ? b.net : 0), 0);
    const credit = hit.reduce((s, b) => s + (b.net < 0 ? -b.net : 0), 0);
    const side = rule.asset && rule.liability ? (debit >= credit ? 'asset' : 'liability') : rule.asset ? 'asset' : 'liability';
    const pair = side === 'asset' ? rule.asset! : rule.liability!;
    const available = side === 'asset' ? debit : credit;
    const requested = toCents(toNumber(r.amount));
    const who = r.partner_code ? ` — ${r.partner_code} ${r.partner_name ?? ''}`.trimEnd() : '';
    moves.push({ account: r.account_code, partnerId: r.partner_id ? String(r.partner_id) : null, from: pair[0], to: pair[1], cents: Math.min(requested, available), requested, source: 'manual', note: `${r.account_code}${who}${r.note ? ` (${r.note})` : ''}` });
  }
  for (const [account, v] of a.prepaid ?? []) {
    const balance = a.bals.filter((b) => b.account === account).reduce((s, b) => s + b.net, 0);
    if (balance <= 0) continue;
    if (account.startsWith('2422')) {
      if (v.short > 0) moves.push({ account, partnerId: null, from: '271', to: '161', cents: Math.min(v.short, balance), requested: v.short, source: 'schedule', note: `${account}: phần phân bổ trong 12 tháng tới` });
    } else if (v.long > 0) {
      moves.push({ account, partnerId: null, from: '161', to: '271', cents: Math.min(v.long, balance), requested: v.long, source: 'schedule', note: `${account}: phần phân bổ sau 12 tháng tới` });
    }
  }
  return moves;
}

const dayBefore = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
type PrepaidSplit = (date: string) => Promise<Map<string, { short: number; long: number }>>;

export async function balanceSheet(a: { tenantId: string; from: string; to: string; branchIds: string[] | null; prepaidSplit?: PrepaidSplit }) {
  const [end, start] = await Promise.all([
    balancesAt(db, { ...a, date: a.to, inclusive: true }),
    balancesAt(db, { ...a, date: a.from, inclusive: false }),
  ]);
  // Tách dài hạn chỉ khi xem cả đơn vị: số khai là số của cả đơn vị.
  const whole = !a.branchIds;
  const openingDate = dayBefore(a.from);
  const endMoves = whole ? await termMoves(db, { tenantId: a.tenantId, date: a.to, bals: end, prepaid: await a.prepaidSplit?.(a.to) }) : [];
  const startMoves = whole ? await termMoves(db, { tenantId: a.tenantId, date: openingDate, bals: start, prepaid: await a.prepaidSplit?.(openingDate) }) : [];
  const e = evaluate(end, endMoves);
  const s = evaluate(start, startMoves);
  const assets = e.values.get('280') ?? 0;
  const sources = e.values.get('440') ?? 0;
  return {
    asOf: a.to,
    openingAsOf: a.from,
    rows: BALANCE_SHEET_LINES.map((def) => ({
      code: def.code,
      name: def.name,
      level: def.level,
      accounts: def.accounts ? def.accounts.join(', ') + (def.exclude ? ` (trừ ${def.exclude.join(', ')})` : '') : '',
      section: Number(def.code.slice(0, 3)) < 300 ? ('assets' as const) : ('sources' as const),
      closing: fromCents(e.values.get(def.code) ?? 0),
      opening: fromCents(s.values.get(def.code) ?? 0),
    })),
    totals: { assets: fromCents(assets), sources: fromCents(sources), difference: fromCents(assets - sources) },
    /** Lãi (+) / lỗ (−) chưa kết chuyển đã cộng vào chỉ tiêu 420b. */
    unclosedProfit: fromCents(e.unclosed),
    unmapped: e.unmapped,
    /** Phần chuyển ngắn hạn ↔ dài hạn tại ngày cuối kỳ và ngày trước đầu kỳ; requested > amount: số khai vượt số dư thực tế. */
    longTerm: {
      applied: whole,
      openingDate,
      closing: endMoves.map(({ cents, requested, ...m }) => ({ ...m, amount: fromCents(cents), requested: fromCents(requested) })),
      opening: startMoves.map(({ cents, requested, ...m }) => ({ ...m, amount: fromCents(cents), requested: fromCents(requested) })),
    },
  };
}
