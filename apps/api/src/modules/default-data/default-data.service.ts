/**
 * Dữ liệu gốc (thư mục db/seeds): bộ danh mục và cấu hình định khoản chuẩn của công ty, lưu bằng tệp JSONL
 * (dòng đầu mô tả tệp, mỗi dòng sau một bản ghi). Người dùng thêm, sửa, xoá trên phần mềm thoải mái; khi cần làm
 * sạch thì "Quay về dữ liệu gốc" cho từng bộ: chép đè từ tệp vào danh mục của đơn vị.
 *
 * Khi quay về một bộ:
 *   - bản ghi có trong tệp: thêm mới hoặc ghi đè tên, cha, tài khoản… theo tệp;
 *   - bản ghi người dùng tự thêm (không có trong tệp): chưa dùng ở đâu thì xoá; đã dùng (sổ cái, chứng từ, chi nhánh,
 *     thẻ tài sản…) thì chỉ khoá (ngừng dùng) để sổ sách cũ vẫn tra được;
 *   - riêng mặt hàng: tệp chỉ sửa nhóm hạch toán, loại thuế của mặt hàng đã có trong phần mềm; mặt hàng chưa có thì
 *     bộ định khoản đọc thẳng từ tệp (không cần nạp vào cơ sở dữ liệu).
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { sql } from 'kysely';
import type { Db } from '../../db/client.js';
import { Errors } from '../../core/errors.js';
import type { DimensionKind } from '@ketoan/contracts';
import { SEEDS_DIR } from '../../db/paths.js';
import { type CodeTable, type Dataset, restoreByCode, usedBy } from './restore-common.js';
import { restoreDimension, restoreAccountTracking, restoreDefaults, restoreReasons } from './restore-dims.js';
import { restoreBranches, restoreWarehouses, restorePartners, ensureBankAccount } from './restore-org.js';
import { restoreGroups, restoreItemClasses, restoreProducts } from './restore-products.js';
import { readSeed } from './seed-files.js';

export { readSeed, seedProduct } from './seed-files.js';
export { type RestoreResult } from './restore-common.js';
export { usedDimensionCodes } from './restore-dims.js';
export { SEEDS_DIR };

const countOf = (table: 'posting_reasons' | 'product_posting_groups' | 'posting_defaults') => async (trx: Db, tenantId: string) =>
  Number((await trx.selectFrom(table).select((eb) => eb.fn.countAll().as('n')).where('tenant_id', '=', tenantId).executeTakeFirstOrThrow()).n);

const dimCount = (kind: string) => async (trx: Db, tenantId: string) =>
  Number((await trx.selectFrom('dimensions').select((eb) => eb.fn.countAll().as('n')).where('tenant_id', '=', tenantId).where('kind', '=', kind).executeTakeFirstOrThrow()).n);

const tableCount = (table: CodeTable | 'products' | 'item_classes' | 'branches' | 'partners' | 'warehouses') => async (trx: Db, tenantId: string) =>
  Number((await (trx.selectFrom(table) as any).select((eb: any) => eb.fn.countAll().as('n')).where('tenant_id', '=', tenantId).executeTakeFirstOrThrow()).n);

const dim = (key: string, title: string, kind: DimensionKind, file: string, screens: string[]): Dataset => ({ key, title, file, screens, current: dimCount(kind), restore: (t, id) => restoreDimension(t, id, kind, file) });

export const DATASETS: Dataset[] = [
  // Thứ tự = thứ tự quay về toàn bộ: bộ sau dùng mã của bộ trước (mặt hàng cần nhóm hạch toán, phân loại, loại thuế; chi nhánh cần bộ phận…).
  {
    key: 'account_tracking', title: 'Hệ thống tài khoản (tên, tính chất, theo dõi chi tiết)', file: 'accounts.csv', screens: ['ACC1'],
    current: async (trx, id) => Number((await trx.selectFrom('accounts').select((eb) => eb.fn.countAll().as('n')).where('tenant_id', '=', id).executeTakeFirstOrThrow()).n),
    restore: restoreAccountTracking,
  },
  { key: 'posting_defaults', title: 'Tài khoản ngầm định', file: 'default-accounts.jsonl', screens: ['ACC41'], current: countOf('posting_defaults'), restore: restoreDefaults },
  {
    key: 'tax_codes', title: 'Loại thuế', file: 'tax-codes.jsonl', screens: ['ACC43'], current: tableCount('tax_codes'),
    restore: (trx, id) => restoreByCode(trx, id, 'tax_codes', 'tax-codes.jsonl', ['name', 'rate', 'direction', 'account_code', 'report_group', 'is_active'],
      usedBy(trx, id, (codes) => sql<{ code: string }>`SELECT DISTINCT tax_code AS code FROM ledger_lines WHERE tenant_id = ${id} AND tax_code = ANY(${codes}::text[]) UNION SELECT tax_out_code FROM products WHERE tenant_id = ${id} AND tax_out_code = ANY(${codes}::text[]) UNION SELECT tax_in_code FROM products WHERE tenant_id = ${id} AND tax_in_code = ANY(${codes}::text[])`)),
  },
  dim('cost_item', 'Danh mục khoản mục', 'cost_item', 'cost-items.jsonl', ['ACC24']),
  dim('department', 'Danh mục bộ phận (gồm từng cửa hàng)', 'department', 'departments.jsonl', ['ACC26']),
  { key: 'branches', title: 'Chi nhánh / cửa hàng', file: 'branches.jsonl', screens: ['DM02'], current: tableCount('branches'), restore: restoreBranches },
  { key: 'warehouses', title: 'Kho theo chi nhánh', file: 'warehouses.jsonl', screens: ['DM12'], current: tableCount('warehouses'), restore: restoreWarehouses },
  { key: 'reasons', title: 'Lý do – tài khoản', file: 'posting-reasons.jsonl', screens: ['ACC18'], current: countOf('posting_reasons'), restore: restoreReasons },
  { key: 'posting_groups', title: 'Mặt hàng – tài khoản (nhóm hạch toán)', file: 'item-classes.jsonl', screens: ['ACC17'], current: countOf('product_posting_groups'), restore: restoreGroups },
  { key: 'item_classes', title: 'Phân loại hàng hoá (nhóm, ngành, nhãn hàng)', file: 'product-categories.jsonl', screens: ['DM11'], current: tableCount('item_classes'), restore: restoreItemClasses },
  { key: 'products', title: 'Danh mục mặt hàng', file: 'product-accounts.jsonl', screens: ['DM10'], current: tableCount('products'), restore: restoreProducts },
  { key: 'partner_groups', title: 'Nhóm đối tượng', file: 'partner-groups.jsonl', screens: ['DM08'], current: tableCount('partner_groups'),
    restore: (trx, id) => restoreByCode(trx, id, 'partner_groups', 'partner-groups.jsonl', ['name', 'kind', 'parent_code', 'note', 'is_active'],
      usedBy(trx, id, (codes) => sql<{ code: string }>`SELECT group_code AS code FROM partners WHERE tenant_id = ${id} AND group_code = ANY(${codes}::text[]) UNION SELECT parent_code FROM partner_groups WHERE tenant_id = ${id} AND parent_code = ANY(${codes}::text[])`)) },
  { key: 'partners', title: 'Đối tượng (nhà cung cấp, chủ nhà, khách buôn, nhân viên, cơ quan…)', file: 'partners.jsonl', screens: ['DM03'], current: tableCount('partners'), restore: restorePartners },
  {
    key: 'bank_accounts', title: 'Tài khoản ngân hàng', file: 'bank-accounts.jsonl', screens: ['DM09'], current: tableCount('bank_accounts'),
    restore: (trx, id) => restoreByCode(trx, id, 'bank_accounts', 'bank-accounts.jsonl', ['bank_name', 'account_no', 'holder', 'account_code', 'bank_address', 'bank_phone', 'contact', 'note', 'is_active'],
      usedBy(trx, id, (codes) => sql<{ code: string }>`SELECT bank_account_code AS code FROM payment_methods WHERE tenant_id = ${id} AND bank_account_code = ANY(${codes}::text[])`),
      async (r, res) => ((await ensureBankAccount(trx, id, String(r.account_code), String(r.bank_name), res)) ? r : null)),
  },
  {
    key: 'payment_methods', title: 'Hình thức thanh toán', file: 'payment-methods.jsonl', screens: ['DM05'], current: tableCount('payment_methods'),
    restore: async (trx, id) => {
      const banks = new Set((await trx.selectFrom('bank_accounts').select('code').where('tenant_id', '=', id).execute()).map((b) => b.code));
      const accounts = new Set((await trx.selectFrom('accounts').select('code').where('tenant_id', '=', id).execute()).map((a) => a.code));
      return restoreByCode(trx, id, 'payment_methods', 'payment-methods.jsonl', ['name', 'account_code', 'bank_account_code', 'is_receivable', 'note', 'sort_order', 'partner_code'],
        usedBy(trx, id, (codes) => sql<{ code: string }>`SELECT DISTINCT method_code AS code FROM sales_payments WHERE tenant_id = ${id} AND method_code = ANY(${codes}::text[])`),
        async (r, res) => {
          if (!accounts.has(String(r.account_code))) { res.warnings.push(`Bỏ qua hình thức ${String(r.code)}: tài khoản ${String(r.account_code)} chưa có`); return null; }
          let partner = r.partner_code ? String(r.partner_code) : null;
          if (partner && !(await trx.selectFrom('partners').select('id').where('tenant_id', '=', id).where('code', '=', partner).executeTakeFirst())) {
            res.warnings.push(`Hình thức ${String(r.code)}: đối tượng nhận hộ ${partner} chưa có, để trống`); partner = null;
          }
          return { ...r, partner_code: partner, bank_account_code: r.bank_account_code && banks.has(String(r.bank_account_code)) ? r.bank_account_code : null };
        });
    },
  },
  dim('employee', 'Danh mục nhân viên', 'employee', 'employees.jsonl', ['DM04']),
  dim('contract', 'Danh mục hợp đồng', 'contract', 'contracts.jsonl', ['ACC25']),
  { key: 'asset_categories', title: 'Loại tài sản', file: 'asset-categories.jsonl', screens: ['ACC37'], current: tableCount('asset_categories'),
    restore: (trx, id) => restoreByCode(trx, id, 'asset_categories', 'asset-categories.jsonl', ['name', 'kind', 'asset_account', 'depreciation_account', 'expense_account', 'useful_life_months', 'parent_code', 'is_active'],
      usedBy(trx, id, (codes) => sql<{ code: string }>`SELECT c.code FROM asset_categories c JOIN assets a ON a.category_id = c.id WHERE c.tenant_id = ${id} AND c.code = ANY(${codes}::text[])`)) },
  dim('tool_group', 'Nhóm công cụ dụng cụ', 'tool_group', 'tool-groups.jsonl', ['ACC19']),
  dim('capital_source', 'Danh mục nguồn vốn', 'capital_source', 'capital-sources.jsonl', ['ACC20']),
  dim('usage_purpose', 'Mục đích sử dụng', 'usage_purpose', 'usage-purposes.jsonl', ['ACC21']),
  dim('case', 'Danh mục vụ việc', 'case', 'cases.jsonl', ['DM06']),
  dim('project', 'Danh mục dự án', 'project', 'projects.jsonl', ['DM07']),
];

export function datasetOf(key: string): Dataset {
  const d = DATASETS.find((x) => x.key === key);
  if (!d) throw Errors.notFound(`bộ dữ liệu gốc ${key}`);
  return d;
}

/** Số bản ghi trong tệp gốc (tệp CSV: số dòng trừ dòng tiêu đề). */
export function seedCount(file: string): number {
  if (file.endsWith('.csv')) return readFileSync(path.join(SEEDS_DIR, file), 'utf8').split(/\r?\n/).filter(Boolean).length - 1;
  return readSeed(file).rows.length;
}
