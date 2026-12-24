/** Cài đặt mua hàng và tài khoản hạch toán. */
import { sql } from 'kysely';
import { type Accounts } from '@ketoan/contracts/purchasing';
import { type Db } from '../../db/client.js';

export interface PurchaseSettings { holidays: string[]; brandOpening: Record<string, Record<string, number>>; accounts: Partial<Accounts>; warnDays: number; /** Đơn giá lệch quá % này so với giá NCC / lần nhập trước thì cảnh báo (một mức cho cả đơn vị). */ priceWarnPct: number;
  /** Phiếu nhập mua bắt buộc lập từ đơn đặt đã duyệt (bật: chặn duyệt phiếu nhập không theo đơn; tắt: chỉ cảnh báo). */
  requireOrder: boolean }

export async function loadSettings(trx: Db, tenantId: string): Promise<PurchaseSettings> {
  const t = await trx.selectFrom('tenants').select('settings').where('id', '=', tenantId).executeTakeFirst();
  const p = ((t?.settings ?? {}) as Record<string, any>).purchase ?? {};
  return { holidays: p.holidays ?? [], brandOpening: p.brandOpening ?? {}, accounts: p.accounts ?? {}, warnDays: Number(p.warnDays ?? 3), priceWarnPct: Number(p.priceWarnPct ?? 2), requireOrder: Boolean(p.requireOrder) };
}

export async function saveSettings(trx: Db, tenantId: string, s: PurchaseSettings): Promise<void> {
  await sql`UPDATE tenants SET settings = jsonb_set(COALESCE(settings, '{}'::jsonb), '{purchase}', ${JSON.stringify(s)}::jsonb) WHERE id = ${tenantId}`.execute(trx);
}

/** Tài khoản dùng khi ghi sổ / xem trước: cài đặt → lý do mặc định → tài khoản chi tiết đầu tiên có trong hệ thống tài khoản. */
export async function resolveAccounts(trx: Db, tenantId: string, s: PurchaseSettings): Promise<Accounts> {
  const rows = await trx.selectFrom('accounts').select(['code', 'is_posting']).where('tenant_id', '=', tenantId).execute();
  const posting = new Set(rows.filter((r) => r.is_posting).map((r) => r.code));
  const sorted = [...posting].sort();
  /** Ứng viên đầu tiên là tài khoản chi tiết; không có thì tài khoản chi tiết đầu tiên mang tiền tố của ứng viên cuối. */
  const pick = (...c: string[]) => c.find((x) => posting.has(x)) ?? sorted.find((x) => x.startsWith(c[c.length - 1]!)) ?? c[c.length - 1]!;
  // Tài khoản tiền: theo hình thức thanh toán tiền mặt (TM) / chuyển khoản (CK) đã khai.
  const methods = await trx.selectFrom('payment_methods').select(['code', 'account_code', 'is_receivable']).where('tenant_id', '=', tenantId).where('is_active', '=', true).execute();
  const methodAcc = (prefix: string, codes: string[]) => methods.find((m) => codes.includes(m.code) && !m.is_receivable && posting.has(m.account_code))?.account_code
    ?? methods.find((m) => !m.is_receivable && m.account_code.startsWith(prefix) && posting.has(m.account_code))?.account_code;
  const reason = await trx.selectFrom('posting_reasons').select(['counter_account', 'flags']).where('tenant_id', '=', tenantId).where('is_active', '=', true).execute();
  const purchase = reason.find((r) => (r.flags as Record<string, unknown>)?.default === 'purchase')?.counter_account;
  return {
    stock: s.accounts.stock ?? pick('1561', '156'),
    vatIn: s.accounts.vatIn ?? pick('1331', '133'),
    payable: s.accounts.payable ?? purchase ?? pick('3312', '33111', '3311', '331'),
    cash: s.accounts.cash ?? methodAcc('111', ['TM']) ?? pick('1111', '111'),
    bank: s.accounts.bank ?? methodAcc('112', ['CK', 'NH']) ?? pick('1121', '112'),
    giftIncome: s.accounts.giftIncome ?? pick('71153', '7118', '711'),
    giftExpense: s.accounts.giftExpense ?? pick('64184', '64188', '6418', '6428'),
    finIncome: s.accounts.finIncome ?? pick('5152', '5158', '515'),
  };
}
