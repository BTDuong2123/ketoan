/** Loại tài sản và thẻ tài sản. */
import { fromCents, toCents } from '@ketoan/contracts';
import { sql } from 'kysely';
import { db, toNumber, type Db } from '../../db/client.js';
import { Errors } from '../../core/errors.js';
import { writeAudit } from '../../core/audit.js';
import type { AuthContext } from '../../core/auth.js';
import { accountRepository } from '../accounts/account.repository.js';
import { type AssetInput, KIND_LABEL, type AssetKind, type CategoryInput } from './asset-types.js';
import type { CalcRow } from './asset-calc.js';

/** Kiểm tra tài khoản: có trong danh mục, là tài khoản chi tiết, đang dùng. */
async function accountProblems(trx: Db, tenantId: string, codes: (string | null | undefined)[], accounts?: Awaited<ReturnType<typeof accountRepository.mapByCode>>) {
  const map = accounts ?? (await accountRepository.mapByCode(trx, tenantId));
  const problems: string[] = [];
  for (const c of codes) {
    if (!c) continue;
    const a = map.get(c);
    if (!a) problems.push(`Tài khoản ${c} không có trong danh mục`);
    else if (!a.is_posting) problems.push(`Tài khoản ${c} là tài khoản tổng hợp, hãy chọn tài khoản chi tiết`);
    else if (!a.is_active) problems.push(`Tài khoản ${c} đã ngừng sử dụng`);
  }
  return problems;
}

async function assertAccounts(trx: Db, tenantId: string, codes: (string | null | undefined)[]) {
  const problems = await accountProblems(trx, tenantId, codes);
  if (problems.length) throw Errors.validation('Tài khoản chưa đúng', problems);
}

/** Danh mục dùng khi kiểm tra một loạt thẻ (nạp một lần). */
async function loadLookups(trx: Db, tenantId: string) {
  const [branches, categories, accounts, extra] = await Promise.all([
    trx.selectFrom('branches').select(['id', 'code']).where('tenant_id', '=', tenantId).execute(),
    trx.selectFrom('asset_categories').select(['id', 'code']).where('tenant_id', '=', tenantId).execute(),
    accountRepository.mapByCode(trx, tenantId),
    trx.selectFrom('dimensions').select(['kind', 'code']).where('tenant_id', '=', tenantId).where('kind', 'in', ['tool_group', 'usage_purpose']).execute(),
  ]);
  return {
    branches: new Map(branches.map((b) => [b.code, b.id])), categories: new Map(categories.map((c) => [c.code, c.id])), accounts,
    toolGroups: new Set(extra.filter((d) => d.kind === 'tool_group').map((d) => d.code)),
    usagePurposes: new Set(extra.filter((d) => d.kind === 'usage_purpose').map((d) => d.code)),
  };
}

type Lookups = Awaited<ReturnType<typeof loadLookups>>;

/** Kiểm tra một thẻ và dựng dòng ghi bảng; trả lỗi thay vì ném để nhập hàng loạt báo đủ mọi dòng sai. */
async function buildAssetRow(trx: Db, tenantId: string, input: AssetInput, lk: Lookups) {
  const problems: string[] = [];
  const warnings: string[] = [];
  const branchId = lk.branches.get(input.branchCode);
  if (!branchId) problems.push(`Chi nhánh ${input.branchCode} không có trong danh mục`);
  const categoryId = input.categoryCode ? lk.categories.get(input.categoryCode) : null;
  if (input.categoryCode && !categoryId) problems.push(`Loại tài sản ${input.categoryCode} không có trong danh mục`);
  if (input.toolGroupCode && !lk.toolGroups.has(input.toolGroupCode)) problems.push(`Nhóm công cụ dụng cụ ${input.toolGroupCode} không có trong danh mục`);
  if (input.usagePurposeCode && !lk.usagePurposes.has(input.usagePurposeCode)) problems.push(`Mục đích sử dụng ${input.usagePurposeCode} không có trong danh mục`);
  const depreciable = input.depreciableAmount ?? input.originalCost;
  if ((input.openingAccumulated ?? 0) > depreciable + 0.5) {
    warnings.push(`Luỹ kế đầu ${fmt(input.openingAccumulated ?? 0)} vượt giá trị tính khấu hao ${fmt(depreciable)} (lố ${fmt((input.openingAccumulated ?? 0) - depreciable)}): không trích thêm; kiểm tra và điều chỉnh bằng Đánh giá lại kèm phiếu kế toán`);
  }
  if (input.status !== 'disposed' && input.openingAsOf && input.openingRemainingMonths === 0 && (input.openingAccumulated ?? 0) < depreciable - 0.5) {
    warnings.push(`Hết số tháng nhưng còn ${fmt(depreciable - (input.openingAccumulated ?? 0))} chưa trích: tháng đầu tiên sẽ trích nốt toàn bộ`);
  }
  if ((input.openingAccumulated ?? 0) > 0 && !input.openingAsOf) problems.push('Có luỹ kế đầu thì phải ghi luỹ kế tính tới ngày nào');
  if (input.status === 'disposed' && !input.disposedDate) problems.push('Thẻ đã ghi giảm phải có ngày ghi giảm');
  if (input.kind === 'fixed_asset' && !input.assetAccount) problems.push('Tài sản cố định phải có tài khoản nguyên giá (211x, 213x)');
  const allocations = input.allocations ?? [];
  if (allocations.length) {
    const total = allocations.reduce((s, a) => s + Number(a.percent), 0);
    if (Math.abs(total - 100) > 0.001) problems.push(`Tổng tỷ lệ phân bổ phải bằng 100% (đang ${total}%)`);
    for (const a of allocations) if (a.branchCode && !lk.branches.has(a.branchCode)) problems.push(`Chi nhánh chịu chi phí ${a.branchCode} không có trong danh mục`);
  }
  problems.push(...(await accountProblems(trx, tenantId, [input.assetAccount, input.depreciationAccount, input.expenseAccount, ...allocations.map((a) => a.expenseAccount)], lk.accounts)));
  const row = {
    code: input.code.trim(), name: input.name.trim(), kind: input.kind, category_id: categoryId ?? null, branch_id: branchId ?? '0',
    unit: input.unit ?? '', quantity: input.quantity ?? 1, acquired_date: input.acquiredDate || null, start_date: input.startDate,
    original_cost: input.originalCost, depreciable_amount: input.depreciableAmount && input.depreciableAmount !== input.originalCost ? input.depreciableAmount : null,
    useful_life_months: input.usefulLifeMonths, monthly_amount: input.monthlyAmount || null, tax_monthly_amount: input.taxMonthlyAmount ?? null,
    opening_accumulated: input.openingAccumulated ?? 0, opening_as_of: input.openingAsOf || null, opening_remaining_months: input.openingRemainingMonths ?? null,
    asset_account: input.assetAccount || null, depreciation_account: input.depreciationAccount, expense_account: input.expenseAccount,
    cost_item_code: input.costItemCode || null, department_code: input.departmentCode || null, contract_code: input.contractCode || null,
    tool_group_code: input.toolGroupCode || null, usage_purpose_code: input.usagePurposeCode || null,
    ...(input.specs !== undefined ? { specs: JSON.stringify(input.specs.filter((s) => s.value)) } : {}),
    status: input.status ?? 'in_use', disposed_date: input.disposedDate || null, note: input.note ?? '',
  };
  const allocRows = allocations.map((a, i) => ({
    line_no: i + 1, percent: a.percent, branch_id: a.branchCode ? lk.branches.get(a.branchCode) ?? null : null, expense_account: a.expenseAccount,
    cost_item_code: a.costItemCode || null, department_code: a.departmentCode || null, contract_code: a.contractCode || null,
  }));
  return { row, allocRows, problems, warnings };
}

const fmt = (n: number) => Math.round(n).toLocaleString('vi-VN');

async function saveAllocations(trx: Db, assetId: string, rows: Awaited<ReturnType<typeof buildAssetRow>>['allocRows']) {
  await trx.deleteFrom('asset_allocations').where('asset_id', '=', assetId).execute();
  if (rows.length) await trx.insertInto('asset_allocations').values(rows.map((r) => ({ ...r, asset_id: assetId }))).execute();
}

interface AssetListRow extends CalcRow {
  id: string; code: string; name: string; kind: string; category_code: string | null; category_name: string | null; branch_code: string; branch_name: string;
  unit: string; quantity: string; acquired_date: string | null; tax_monthly_amount: string | null;
  asset_account: string | null; depreciation_account: string; expense_account: string;
  cost_item_code: string | null; department_code: string | null; contract_code: string | null; tool_group_code: string | null; usage_purpose_code: string | null; specs: { name: string; value: string }[] | null; has_photo: boolean; note: string; posted: string; last_period: string | null; reval_acc: string; reval_cost: string;
}

/** Loại tài sản. */
export const assetCategories = {
  /* ---------------- Loại tài sản ---------------- */
  async listCategories(auth: AuthContext) {
    const rows = await db.selectFrom('asset_categories').selectAll().where('tenant_id', '=', auth.tenantId).orderBy('kind').orderBy('code').execute();
    return rows.map((r) => ({ code: r.code, name: r.name, kind: r.kind, kindLabel: KIND_LABEL[r.kind as AssetKind], assetAccount: r.asset_account, depreciationAccount: r.depreciation_account, expenseAccount: r.expense_account, usefulLifeMonths: r.useful_life_months, parentCode: r.parent_code, isActive: r.is_active }));
  },

  async saveCategory(auth: AuthContext, input: CategoryInput, existingCode?: string) {
    return db.transaction().execute(async (trx) => {
      const code = (existingCode ?? input.code).trim();
      // Loại cha (đã có loại con) khai tài khoản tổng hợp; loại thường khai tài khoản chi tiết.
      const isGroup = Boolean(existingCode && (await trx.selectFrom('asset_categories').select('id').where('tenant_id', '=', auth.tenantId).where('parent_code', '=', code).executeTakeFirst()));
      if (isGroup) {
        const map = await accountRepository.mapByCode(trx, auth.tenantId);
        const missing = [input.assetAccount, input.depreciationAccount, input.expenseAccount].filter((c): c is string => Boolean(c) && !map.has(c!));
        if (missing.length) throw Errors.validation('Tài khoản chưa đúng', missing.map((c) => `Tài khoản ${c} không có trong danh mục`));
      } else await assertAccounts(trx, auth.tenantId, [input.assetAccount, input.depreciationAccount, input.expenseAccount]);
      const parent = input.parentCode?.trim() || null;
      if (parent) {
        if (parent === code) throw Errors.validation('Loại cha không được là chính nó');
        if (!(await trx.selectFrom('asset_categories').select('id').where('tenant_id', '=', auth.tenantId).where('code', '=', parent).executeTakeFirst())) throw Errors.validation(`Loại cha ${parent} không có trong danh mục`);
      }
      const values = { name: input.name.trim(), kind: input.kind, asset_account: input.assetAccount || null, depreciation_account: input.depreciationAccount, expense_account: input.expenseAccount, useful_life_months: input.usefulLifeMonths || null, parent_code: parent, is_active: input.isActive ?? true };
      if (existingCode) {
        const r = await trx.updateTable('asset_categories').set(values).where('tenant_id', '=', auth.tenantId).where('code', '=', existingCode).executeTakeFirst();
        if (!Number(r.numUpdatedRows)) throw Errors.notFound(`loại tài sản ${existingCode}`);
      } else {
        const dup = await trx.selectFrom('asset_categories').select('id').where('tenant_id', '=', auth.tenantId).where('code', '=', input.code.trim()).executeTakeFirst();
        if (dup) throw Errors.conflict(`Mã loại tài sản ${input.code} đã có`);
        await trx.insertInto('asset_categories').values({ tenant_id: auth.tenantId, code: input.code.trim(), ...values }).execute();
      }
      await writeAudit(trx, { tenantId: auth.tenantId, actor: auth.actor, action: existingCode ? 'asset_category.update' : 'asset_category.create', objectType: 'asset_category', objectId: existingCode ?? input.code, after: input });
      return { code: existingCode ?? input.code.trim() };
    });
  },

  async removeCategory(auth: AuthContext, code: string) {
    return db.transaction().execute(async (trx) => {
      const before = await trx.selectFrom('asset_categories').selectAll().where('tenant_id', '=', auth.tenantId).where('code', '=', code).executeTakeFirst();
      if (!before) throw Errors.notFound(`loại tài sản ${code}`);
      const child = await trx.selectFrom('asset_categories').select('code').where('tenant_id', '=', auth.tenantId).where('parent_code', '=', code).executeTakeFirst();
      if (child) throw Errors.conflict(`Loại ${code} có loại con (${child.code}): xoá loại con trước`);
      const used = await trx.selectFrom('assets').select('code').where('tenant_id', '=', auth.tenantId).where('category_id', '=', before.id).executeTakeFirst();
      if (used) throw Errors.conflict(`Loại ${code} đang dùng ở thẻ ${used.code}: bỏ tích "Theo dõi" để ngừng dùng`);
      await trx.deleteFrom('asset_categories').where('id', '=', before.id).execute();
      await writeAudit(trx, { tenantId: auth.tenantId, actor: auth.actor, action: 'asset_category.delete', objectType: 'asset_category', objectId: code, before });
      return { code };
    });
  },
};

/** Thẻ tài sản: danh sách, thêm, sửa, xoá, nhập từ Excel. */
export const assetCrud = {
  /* ---------------- Thẻ tài sản ---------------- */
  async list(auth: AuthContext, q: { kind?: AssetKind; search?: string; code?: string }) {
    const res = await sql<AssetListRow>`
      SELECT a.id, a.code, a.name, a.kind, c.code AS category_code, c.name AS category_name, b.code AS branch_code, b.name AS branch_name,
             a.unit, a.quantity, a.acquired_date::text, a.start_date::text, a.original_cost, a.depreciable_amount, a.useful_life_months, a.monthly_amount, a.tax_monthly_amount,
             a.opening_accumulated, a.opening_as_of::text, a.opening_remaining_months, a.asset_account, a.depreciation_account, a.expense_account,
             a.cost_item_code, a.department_code, a.contract_code, a.tool_group_code, a.usage_purpose_code, a.specs, (a.photo IS NOT NULL) AS has_photo, a.status, a.disposed_date::text, a.note,
             COALESCE((SELECT SUM(d.amount) FROM asset_depreciations d WHERE d.asset_id = a.id), 0) AS posted,
             (SELECT to_char(make_date(d.year, d.month, 1), 'YYYY-MM') FROM asset_depreciations d
               WHERE d.asset_id = a.id ORDER BY d.year DESC, d.month DESC LIMIT 1) AS last_period,
             COALESCE((SELECT SUM((e.payload->>'accumulatedDelta')::numeric) FROM asset_events e WHERE e.asset_id = a.id AND e.kind = 'revaluation'), 0) AS reval_acc,
             COALESCE((SELECT SUM((e.payload->>'costDelta')::numeric) FROM asset_events e WHERE e.asset_id = a.id AND e.kind = 'revaluation'), 0) AS reval_cost
        FROM assets a
        JOIN branches b ON b.id = a.branch_id
        LEFT JOIN asset_categories c ON c.id = a.category_id
       WHERE a.tenant_id = ${auth.tenantId}
         ${q.kind ? sql`AND a.kind = ${q.kind}` : sql``}
         ${q.code ? sql`AND a.code = ${q.code}` : sql``}
         ${q.search ? sql`AND (a.code ILIKE ${'%' + q.search + '%'} OR a.name ILIKE ${'%' + q.search + '%'})` : sql``}
       ORDER BY a.kind, a.code`.execute(db);
    const ids = res.rows.map((r) => r.id);
    const allocs = ids.length
      ? await db.selectFrom('asset_allocations as l').leftJoin('branches as b', 'b.id', 'l.branch_id').select(['l.asset_id', 'l.line_no', 'l.percent', 'b.code as branch_code', 'l.expense_account', 'l.cost_item_code', 'l.department_code', 'l.contract_code']).where('l.asset_id', 'in', ids).orderBy('l.line_no').execute()
      : [];
    return res.rows.map((r) => {
      const cost = toNumber(r.original_cost) + toNumber(r.reval_cost);
      const depreciable = (r.depreciable_amount === null ? toNumber(r.original_cost) : toNumber(r.depreciable_amount)) + toNumber(r.reval_cost);
      const accumulated = toNumber(r.opening_accumulated) + toNumber(r.reval_acc) + toNumber(r.posted);
      return {
        code: r.code, name: r.name, kind: r.kind, kindLabel: KIND_LABEL[r.kind as AssetKind], categoryCode: r.category_code, categoryName: r.category_name,
        branchCode: r.branch_code, branchName: r.branch_name, unit: r.unit, quantity: toNumber(r.quantity), acquiredDate: r.acquired_date, startDate: r.start_date,
        originalCost: toNumber(r.original_cost), currentCost: cost, depreciableAmount: r.depreciable_amount === null ? null : toNumber(r.depreciable_amount),
        usefulLifeMonths: r.useful_life_months, monthlyAmount: r.monthly_amount === null ? null : toNumber(r.monthly_amount), taxMonthlyAmount: r.tax_monthly_amount === null ? null : toNumber(r.tax_monthly_amount),
        openingAccumulated: toNumber(r.opening_accumulated), openingAsOf: r.opening_as_of, openingRemainingMonths: r.opening_remaining_months,
        assetAccount: r.asset_account, depreciationAccount: r.depreciation_account, expenseAccount: r.expense_account,
        costItemCode: r.cost_item_code, departmentCode: r.department_code, contractCode: r.contract_code, toolGroupCode: r.tool_group_code, usagePurposeCode: r.usage_purpose_code, specs: r.specs ?? [], hasPhoto: r.has_photo, status: r.status,
        disposedDate: r.disposed_date, note: r.note, accumulated: fromCents(toCents(accumulated)), remaining: fromCents(toCents(depreciable - accumulated)), lastPeriod: r.last_period,
        allocations: allocs.filter((l) => l.asset_id === r.id).map((l) => ({ percent: toNumber(l.percent), branchCode: l.branch_code, expenseAccount: l.expense_account, costItemCode: l.cost_item_code, departmentCode: l.department_code, contractCode: l.contract_code })),
      };
    });
  },

  async create(auth: AuthContext, input: AssetInput) {
    return db.transaction().execute(async (trx) => {
      const dup = await trx.selectFrom('assets').select('id').where('tenant_id', '=', auth.tenantId).where('code', '=', input.code.trim()).executeTakeFirst();
      if (dup) throw Errors.conflict(`Mã tài sản ${input.code} đã có`);
      const b = await buildAssetRow(trx, auth.tenantId, input, await loadLookups(trx, auth.tenantId));
      if (b.problems.length) throw Errors.validation('Thẻ tài sản chưa đúng', b.problems);
      const r = await trx.insertInto('assets').values({ tenant_id: auth.tenantId, ...b.row }).returning('id').executeTakeFirstOrThrow();
      await saveAllocations(trx, r.id, b.allocRows);
      await writeAudit(trx, { tenantId: auth.tenantId, actor: auth.actor, action: 'asset.create', objectType: 'asset', objectId: b.row.code, after: input });
      return { code: b.row.code, warnings: b.warnings };
    });
  },

  async update(auth: AuthContext, code: string, input: AssetInput) {
    return db.transaction().execute(async (trx) => {
      const cur = await trx.selectFrom('assets').selectAll().where('tenant_id', '=', auth.tenantId).where('code', '=', code).executeTakeFirst();
      if (!cur) throw Errors.notFound(`tài sản ${code}`);
      const b = await buildAssetRow(trx, auth.tenantId, { ...input, code }, await loadLookups(trx, auth.tenantId));
      if (b.problems.length) throw Errors.validation('Thẻ tài sản chưa đúng', b.problems);
      await trx.updateTable('assets').set({ ...b.row, updated_at: new Date() }).where('id', '=', cur.id).execute();
      await saveAllocations(trx, cur.id, b.allocRows);
      await writeAudit(trx, { tenantId: auth.tenantId, actor: auth.actor, action: 'asset.update', objectType: 'asset', objectId: code, before: cur, after: input });
      return { code, warnings: b.warnings };
    });
  },

  async remove(auth: AuthContext, code: string) {
    return db.transaction().execute(async (trx) => {
      const cur = await trx.selectFrom('assets').select(['id']).where('tenant_id', '=', auth.tenantId).where('code', '=', code).executeTakeFirst();
      if (!cur) throw Errors.notFound(`tài sản ${code}`);
      const used = await trx.selectFrom('asset_depreciations').select('id').where('asset_id', '=', cur.id).where('amount', '<>', '0').executeTakeFirst();
      if (used) throw Errors.conflict('Tài sản đã có tháng trích khấu hao / phân bổ: không xoá được. Ghi giảm (thanh lý) hoặc tạm ngừng thay cho xoá.');
      await trx.deleteFrom('assets').where('id', '=', cur.id).execute();
      await writeAudit(trx, { tenantId: auth.tenantId, actor: auth.actor, action: 'asset.delete', objectType: 'asset', objectId: code });
      return { code };
    });
  },

  /**
   * Nhập hàng loạt thẻ tài sản (chuyển sổ, nhập từ Excel). Kiểm tra hết rồi mới ghi: có dòng sai thì không ghi
   * dòng nào và trả danh sách lỗi theo dòng. Mã đã có: cập nhật nếu thẻ chưa trích tháng nào, ngược lại báo lỗi.
   * createBranches: chi nhánh chưa có thì tạo (tên = mã) thay vì báo lỗi.
   */
  async importMany(auth: AuthContext, q: { assets: AssetInput[]; createBranches?: boolean; dryRun?: boolean }) {
    return db.transaction().execute(async (trx) => {
      if (q.createBranches && !q.dryRun) {
        const codes = [...new Set(q.assets.flatMap((a) => [a.branchCode, ...(a.allocations ?? []).map((l) => l.branchCode ?? '')]).filter(Boolean))];
        const have = new Set((await trx.selectFrom('branches').select('code').where('tenant_id', '=', auth.tenantId).execute()).map((b) => b.code));
        const missing = codes.filter((c) => !have.has(c));
        if (missing.length) await trx.insertInto('branches').values(missing.map((c) => ({ tenant_id: auth.tenantId, code: c, name: `Chi nhánh ${c}` }))).execute();
      }
      const lk = await loadLookups(trx, auth.tenantId);
      const existing = new Map((await trx.selectFrom('assets').select(['id', 'code']).where('tenant_id', '=', auth.tenantId).execute()).map((a) => [a.code, a.id]));
      const used = new Set((await sql<{ code: string }>`SELECT DISTINCT a.code FROM assets a JOIN asset_depreciations d ON d.asset_id = a.id AND d.amount <> 0 WHERE a.tenant_id = ${auth.tenantId}`.execute(trx)).rows.map((r) => r.code));
      const errors: { row: number; code: string; problems: string[] }[] = [];
      const warnings: { row: number; code: string; warnings: string[] }[] = [];
      const seen = new Set<string>();
      const built = [];
      for (const [i, input] of q.assets.entries()) {
        const b = await buildAssetRow(trx, auth.tenantId, input, lk);
        // Kiểm tra trước khi tự tạo chi nhánh: chi nhánh chưa có không tính là lỗi.
        if (q.dryRun && q.createBranches) b.problems = b.problems.filter((x) => !/^Chi nhánh( chịu chi phí)? .* không có trong danh mục$/.test(x));
        if (seen.has(b.row.code)) b.problems.push('Trùng mã với dòng khác trong tệp');
        seen.add(b.row.code);
        if (used.has(b.row.code)) b.problems.push('Mã đã có và đã trích khấu hao: sửa trên thẻ, không nhập đè');
        if (b.problems.length) errors.push({ row: i + 1, code: b.row.code, problems: b.problems });
        if (b.warnings.length) warnings.push({ row: i + 1, code: b.row.code, warnings: b.warnings });
        built.push(b);
      }
      if (errors.length || q.dryRun) return { created: 0, updated: 0, errors, warnings, dryRun: Boolean(q.dryRun) };
      let created = 0;
      let updated = 0;
      for (const b of built) {
        const id = existing.get(b.row.code);
        if (id) {
          await trx.updateTable('assets').set({ ...b.row, updated_at: new Date() }).where('id', '=', id).execute();
          await saveAllocations(trx, id, b.allocRows);
          updated += 1;
        } else {
          const r = await trx.insertInto('assets').values({ tenant_id: auth.tenantId, ...b.row }).returning('id').executeTakeFirstOrThrow();
          await saveAllocations(trx, r.id, b.allocRows);
          created += 1;
        }
      }
      await writeAudit(trx, { tenantId: auth.tenantId, actor: auth.actor, action: 'asset.import', objectType: 'asset', objectId: `${q.assets.length}`, after: { created, updated } });
      return { created, updated, errors, warnings };
    });
  },
};
