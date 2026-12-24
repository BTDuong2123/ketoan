/** Quy tắc kết chuyển: bộ mặc định, thứ tự, kiểm tra hợp lệ. */
import { createHash } from 'node:crypto';
import { type ClosingMode, type ClosingRule } from '@ketoan/contracts';
import { sql } from 'kysely';
import { db, type Db } from '../../db/client.js';
import { Errors } from '../../core/errors.js';
import { writeAudit } from '../../core/audit.js';
import type { AuthContext } from '../../core/auth.js';
import type { Account } from '../../db/types.js';
import { accountRepository } from '../accounts/account.repository.js';
import { tracksPartner, periodRange } from './closing-common.js';

/**
 * Bộ bút toán kết chuyển mặc định (đơn vị chưa khai riêng thì dùng bộ này), chạy theo thứ tự seq:
 * chi phí sản xuất về 154 rồi 154 về giá vốn; giảm trừ doanh thu về doanh thu; doanh thu, giá vốn,
 * thu nhập và chi phí sang 911; cuối cùng 911 sang lợi nhuận chưa phân phối (lấy cả số dư đầu kỳ).
 */
export const DEFAULT_CLOSING_RULES: ClosingRule[] = [
  { seq: 0, fromAccount: '621', toAccount: '154', mode: 'debit', description: 'Kết chuyển chi phí nguyên vật liệu sản xuất dịch vụ', isActive: true, includeOpening: false },
  { seq: 0, fromAccount: '711', toAccount: '911', mode: 'balance', description: 'Kết chuyển thu nhập khác', isActive: true, includeOpening: false },
  { seq: 0, fromAccount: '811', toAccount: '911', mode: 'debit', description: 'Kết chuyển chi phí khác', isActive: true, includeOpening: false },
  { seq: 10, fromAccount: '154', toAccount: '6324', mode: 'debit', description: 'Ghi nhận giá vốn dịch vụ sản xuất', isActive: true, includeOpening: false },
  { seq: 74, fromAccount: '5211', toAccount: '51111', mode: 'debit', description: 'Kết chuyển chiết khấu thương mại', isActive: true, includeOpening: false },
  { seq: 75, fromAccount: '5212', toAccount: '51111', mode: 'debit', description: 'Kết chuyển giảm giá hàng bán', isActive: true, includeOpening: false },
  { seq: 77, fromAccount: '5213', toAccount: '51111', mode: 'debit', description: 'Kết chuyển hàng bán bị trả lại', isActive: true, includeOpening: false },
  { seq: 80, fromAccount: '511', toAccount: '911', mode: 'credit', description: 'Kết chuyển doanh thu bán hàng', isActive: true, includeOpening: false },
  { seq: 85, fromAccount: '632', toAccount: '911', mode: 'debit', description: 'Kết chuyển giá vốn hàng bán', isActive: true, includeOpening: false },
  { seq: 87, fromAccount: '515', toAccount: '911', mode: 'credit', description: 'Kết chuyển doanh thu hoạt động tài chính', isActive: true, includeOpening: false },
  { seq: 90, fromAccount: '635', toAccount: '911', mode: 'debit', description: 'Kết chuyển chi phí hoạt động tài chính', isActive: true, includeOpening: false },
  { seq: 93, fromAccount: '821', toAccount: '911', mode: 'debit', description: 'Kết chuyển chi phí thuế thu nhập doanh nghiệp', isActive: true, includeOpening: false },
  { seq: 94, fromAccount: '641', toAccount: '911', mode: 'debit', description: 'Kết chuyển chi phí bán hàng', isActive: true, includeOpening: false },
  { seq: 95, fromAccount: '642', toAccount: '911', mode: 'debit', description: 'Kết chuyển chi phí quản lý doanh nghiệp', isActive: true, includeOpening: false },
  { seq: 100, fromAccount: '911', toAccount: '4212', mode: 'balance', description: 'Kết chuyển lãi, lỗ', isActive: true, includeOpening: true },
];

/** Đầu số được kết chuyển ĐI: doanh thu, chi phí (loại 5–8), chi phí sản xuất dở dang 154, xác định kết quả 911. */
const SOURCE_PREFIXES = ['5', '6', '7', '8', '154', '911'];

/** Đầu số được kết chuyển ĐẾN: 154, 155 (sản xuất), 5xx (nhận giảm trừ), 632x (giá vốn), 911, 421x (lợi nhuận). */
const TARGET_PREFIXES = ['154', '155', '5', '632', '911', '421'];

export const PROFIT_PREFIX = '421';
export const RESULT_PREFIX = '911';
export const startsAny = (code: string, prefixes: string[]) => prefixes.some((p) => code.startsWith(p));

/** Tài khoản phải hết số dư sau kết chuyển: doanh thu, chi phí (loại 5–8) và 911. */
export const isProfitLossAccount = (code: string) => /^[5-8]/.test(code) || code.startsWith(RESULT_PREFIX);

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

/** Thứ tự chạy: seq rồi đầu số nguồn (giống thứ tự đọc từ bảng closing_rules). */
export function orderRules(rules: ClosingRule[]): ClosingRule[] {
  return [...rules].sort((a, b) => a.seq - b.seq || (a.fromAccount < b.fromAccount ? -1 : a.fromAccount > b.fromAccount ? 1 : 0));
}

/** Mã băm của bộ quy tắc (không phụ thuộc thứ tự nhập): cùng nội dung thì cùng mã. */
export function hashRules(rules: ClosingRule[]): string {
  return sha256(JSON.stringify(orderRules(rules).map((r) => [r.seq, r.fromAccount, r.toAccount, r.mode, r.description, r.isActive, r.includeOpening])));
}

export interface RuleCheck {
  /** Lỗi: không cho lưu, không cho kết chuyển. */
  errors: string[];
  /** Cảnh báo: vẫn cho lưu, hiện để kế toán xem lại. */
  warnings: string[];
}

/**
 * Kiểm tra bộ bút toán kết chuyển mẫu. Dùng chung khi lưu ('save'), khi xem danh sách và trước mỗi lần kết chuyển ('run').
 * Khi chạy, bước có đầu số nguồn không khớp tài khoản nào trong danh mục không bao giờ sinh dòng nên chỉ cảnh báo
 * (bộ mặc định có 621, 154… mà danh mục của đơn vị có thể không có); khi lưu thì là lỗi như trước.
 */
export function validateRules(rules: ClosingRule[], accounts: Map<string, Account>, mode: 'save' | 'run' = 'run'): RuleCheck {
  const errors: string[] = [];
  const warnings: string[] = [];
  const codes = [...accounts.keys()];
  const name = (r: ClosingRule) => `${r.fromAccount} → ${r.toAccount}`;

  rules.forEach((r, i) => {
    const at = `Dòng ${i + 1} (${name(r)})`;
    const hasSource = codes.some((c) => c.startsWith(r.fromAccount));
    if (!hasSource) {
      if (mode === 'save') errors.push(`${at}: không có tài khoản nào bắt đầu bằng ${r.fromAccount}`);
      else if (r.isActive) warnings.push(`${at}: danh mục không có tài khoản nào bắt đầu bằng ${r.fromAccount}, bước này không có tác dụng`);
    }
    const t = accounts.get(r.toAccount);
    if (hasSource || mode === 'save') {
      if (!t) errors.push(`${at}: tài khoản đích ${r.toAccount} không có trong danh mục`);
      else if (!t.is_posting) errors.push(`${at}: tài khoản đích ${r.toAccount} là tài khoản tổng hợp, hãy khai tài khoản chi tiết`);
      else if (tracksPartner(t)) errors.push(`${at}: tài khoản đích ${r.toAccount} đang theo dõi đối tượng, không dùng làm tài khoản đích được`);
    }
    if (!r.isActive) return;
    if (!startsAny(r.fromAccount, SOURCE_PREFIXES)) errors.push(`${at}: chỉ kết chuyển từ tài khoản doanh thu, chi phí (loại 5–8), 154 hoặc 911; không kết chuyển ${r.fromAccount}`);
    if (!startsAny(r.toAccount, TARGET_PREFIXES)) errors.push(`${at}: tài khoản đích chỉ được là 154, 155, 5xx, 632x, 911 hoặc 421x; không dùng ${r.toAccount}`);
    if (r.toAccount.startsWith(r.fromAccount)) errors.push(`${at}: tài khoản đích nằm trong đầu số nguồn ${r.fromAccount}`);
    const revenue = (r.fromAccount.startsWith('5') && !r.fromAccount.startsWith('521')) || r.fromAccount.startsWith('7');
    const expense = /^[68]/.test(r.fromAccount) || r.fromAccount.startsWith('521') || r.fromAccount.startsWith('154');
    if (revenue && r.mode === 'debit') warnings.push(`${at}: ${r.fromAccount} là doanh thu, thu nhập nhưng chọn kết chuyển bên Nợ`);
    if (expense && r.mode === 'credit') warnings.push(`${at}: ${r.fromAccount} là chi phí, giảm trừ nhưng chọn kết chuyển bên Có`);
    if (r.includeOpening && !r.fromAccount.startsWith(RESULT_PREFIX)) warnings.push(`${at}: "Lấy số dư đầu" chỉ nên bật cho bước 911 → 421`);
  });

  const active = orderRules(rules.filter((r) => r.isActive));
  // Bước sau không được đổ số vào đầu số mà bước trước đã kết chuyển hết (số đó sẽ treo lại).
  for (let i = 0; i < active.length; i++) {
    for (let j = i + 1; j < active.length; j++) {
      const [a, b] = [active[i]!, active[j]!];
      if (b.toAccount.startsWith(a.fromAccount)) {
        errors.push(`Bước ${name(b)} (thứ tự ${b.seq}) đổ số vào ${b.toAccount} nhưng ${a.fromAccount} đã kết chuyển ở bước ${name(a)} (thứ tự ${a.seq}); hãy đặt ${name(b)} chạy trước`);
      }
    }
  }
  const profit = active.filter((r) => r.toAccount.startsWith(PROFIT_PREFIX));
  if (profit.length !== 1) {
    errors.push(profit.length ? `Có ${profit.length} bước kết chuyển vào ${PROFIT_PREFIX}x; chỉ được một bước 911 → 421x` : 'Chưa có bước kết chuyển lãi lỗ 911 → 421x đang áp dụng');
  } else {
    const p = profit[0]!;
    if (!p.fromAccount.startsWith(RESULT_PREFIX)) errors.push(`Bước kết chuyển lãi lỗ phải đi từ 911, không từ ${p.fromAccount}`);
    if (p.mode !== 'balance') errors.push('Bước kết chuyển lãi lỗ 911 → 421x phải là kiểu "Hai chiều (theo số dư)"');
    if (!p.includeOpening) errors.push('Bước kết chuyển lãi lỗ 911 → 421x phải bật "Lấy số dư đầu" để 911 không còn số treo từ kỳ trước');
    if (active.at(-1) !== p) errors.push('Bước kết chuyển lãi lỗ 911 → 421x phải chạy sau cùng (thứ tự lớn nhất)');
  }

  const sources = active.map((r) => r.fromAccount);
  const uncovered = [...accounts.values()].filter((a) => a.is_posting && /^[5-8]/.test(a.code) && !startsAny(a.code, sources)).map((a) => a.code).sort();
  if (uncovered.length) {
    warnings.push(`Tài khoản doanh thu, chi phí chưa có bước kết chuyển (phát sinh sẽ còn số dư): ${uncovered.slice(0, 30).join(', ')}${uncovered.length > 30 ? ` và ${uncovered.length - 30} tài khoản khác` : ''}`);
  }
  return { errors: [...new Set(errors)], warnings: [...new Set(warnings)] };
}

interface RuleSet { rules: ClosingRule[]; isDefault: boolean; version: number | null; hash: string }

export async function loadRuleSet(trx: Db, tenantId: string): Promise<RuleSet> {
  const rows = await trx.selectFrom('closing_rules').selectAll().where('tenant_id', '=', tenantId).execute();
  if (!rows.length) return { rules: DEFAULT_CLOSING_RULES, isDefault: true, version: 0, hash: hashRules(DEFAULT_CLOSING_RULES) };
  const rules = orderRules(rows.map((r) => ({ seq: r.seq, fromAccount: r.from_account, toAccount: r.to_account, mode: r.mode as ClosingMode, description: r.description, isActive: r.is_active, includeOpening: r.include_opening })));
  const v = await trx.selectFrom('closing_rule_versions').select((eb) => eb.fn.max('version').as('v')).where('tenant_id', '=', tenantId).executeTakeFirst();
  return { rules, isDefault: false, version: v?.v ?? null, hash: hashRules(rules) };
}

export async function scope(trx: Db, auth: AuthContext, input: { period: string; branchCodes: string[] }) {
  const branches = await trx.selectFrom('branches').select(['id', 'code', 'name']).where('tenant_id', '=', auth.tenantId).where('code', 'in', input.branchCodes).orderBy('code').execute();
  const missing = input.branchCodes.filter((c) => !branches.some((b) => b.code === c));
  if (missing.length) throw Errors.validation(`Chi nhánh chưa khai báo: ${missing.join(', ')}`);
  return { branches, ruleSet: await loadRuleSet(trx, auth.tenantId), accounts: await accountRepository.mapByCode(trx, auth.tenantId), range: periodRange(input.period) };
}

/** Bộ quy tắc có lỗi thì không kết chuyển. */
export function assertRulesUsable(ruleSet: RuleSet, accounts: Map<string, Account>) {
  const check = validateRules(ruleSet.rules, accounts);
  if (check.errors.length) throw Errors.posting('Bút toán kết chuyển mẫu chưa hợp lệ, sửa ở thẻ "Bút toán kết chuyển mẫu" trước khi kết chuyển', check.errors);
}

/** Quy tắc kết chuyển: danh sách, lưu bản mới, lịch sử. */
export const closingRulesApi = {
  async listRules(auth: AuthContext): Promise<{ rules: ClosingRule[]; isDefault: boolean; version: number | null; hash: string } & RuleCheck> {
    const set = await loadRuleSet(db, auth.tenantId);
    const check = validateRules(set.rules, await accountRepository.mapByCode(db, auth.tenantId));
    return { rules: set.rules, isDefault: set.isDefault, version: set.version, hash: set.hash, ...check };
  },

  /** Thay toàn bộ danh sách bút toán kết chuyển mẫu của đơn vị; khác bộ đang dùng thì ghi thêm một phiên bản. */
  async saveRules(auth: AuthContext, rules: ClosingRule[], note = '') {
    if (!rules.length) throw Errors.validation('Bạn chưa khai báo tài khoản kết chuyển');
    const accounts = await accountRepository.mapByCode(db, auth.tenantId);
    const check = validateRules(rules, accounts, 'save');
    if (check.errors.length) throw Errors.validation('Bút toán kết chuyển mẫu chưa hợp lệ', check.errors);
    const ordered = orderRules(rules);
    await db.transaction().execute(async (trx) => {
      // Khoá theo đơn vị để hai người lưu cùng lúc không trùng số phiên bản.
      await sql`SELECT pg_advisory_xact_lock(hashtext('closing_rules'), ${Number(auth.tenantId)}::int)`.execute(trx);
      const before = await loadRuleSet(trx, auth.tenantId);
      const hash = hashRules(ordered);
      if (!before.isDefault && before.hash === hash) return;
      await trx.deleteFrom('closing_rules').where('tenant_id', '=', auth.tenantId).execute();
      await trx.insertInto('closing_rules').values(ordered.map((r) => ({ tenant_id: auth.tenantId, seq: r.seq, from_account: r.fromAccount, to_account: r.toAccount, mode: r.mode, description: r.description, is_active: r.isActive, include_opening: r.includeOpening }))).execute();
      const version = (before.version ?? 0) + 1;
      await trx.insertInto('closing_rule_versions').values({ tenant_id: auth.tenantId, version, rules: JSON.stringify(ordered), note, created_by: auth.actor, created_by_name: auth.actorName }).execute();
      await writeAudit(trx, {
        tenantId: auth.tenantId, actor: auth.actor, action: 'closing.rules', objectType: 'closing_rules', objectId: auth.tenantId,
        before: { version: before.version, isDefault: before.isDefault, rules: before.rules }, after: { version, rules: ordered, note },
      });
    });
    return closingRulesApi.listRules(auth);
  },

  /** Lịch sử phiên bản bộ bút toán kết chuyển mẫu, mới nhất trước. */
  async listRuleVersions(auth: AuthContext) {
    const rows = await db.selectFrom('closing_rule_versions').selectAll().where('tenant_id', '=', auth.tenantId).orderBy('version', 'desc').execute();
    return rows.map((r) => ({ version: r.version, rules: r.rules as ClosingRule[], note: r.note, createdBy: r.created_by_name || r.created_by, createdAt: r.created_at }));
  },
};
