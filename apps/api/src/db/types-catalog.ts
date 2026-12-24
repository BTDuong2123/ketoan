/** Bảng danh mục: chi nhánh, kho, tài khoản, đối tượng, hàng hoá, giá, thuế, đối tượng phân tích. */
import type { ColumnType, Generated } from 'kysely';
import type { TimestampDefault, DateOnly, Numeric, JsonDefault } from './types-columns.js';

export interface BranchesTable {
  id: Generated<string>;
  tenant_id: string;
  code: string;
  name: string;
  accounting_unit_id: string | null;
  address: string | null;
  external_ref: string | null;
  is_active: Generated<boolean>;
  created_at: TimestampDefault;
  department_code: string | null;
  note: Generated<string>;
  company_name: Generated<string>;
  tax_code: Generated<string>;
  phone: Generated<string>;
  fax: Generated<string>;
  /** Shop: chi nhánh cha. */
  parent_id: ColumnType<string | null, string | null | undefined, string | null>;
  /** branch = chi nhánh cha (kho tổng), shop = cửa hàng con, '' = chưa xếp. */
  level: Generated<string>;
}

/** Kho của từng chi nhánh (DM12). */
export interface WarehousesTable {
  id: Generated<string>;
  tenant_id: string;
  code: string;
  branch_id: string;
  name: Generated<string>;
  address: Generated<string>;
  is_active: Generated<boolean>;
  is_default: Generated<boolean>;
  is_promo: Generated<boolean>;
  account: Generated<string>;
  note: Generated<string>;
  created_at: TimestampDefault;
  updated_at: TimestampDefault;
}

export interface AccountsTable {
  id: Generated<string>;
  tenant_id: string;
  code: string;
  name: string;
  name_en: string | null;
  parent_code: string | null;
  level: Generated<number>;
  normal_side: Generated<string>;
  is_posting: Generated<boolean>;
  track_partner: Generated<boolean>;
  track_cost_item: Generated<boolean>;
  track_department: Generated<boolean>;
  track_contract: Generated<boolean>;
  track_employee: Generated<boolean>;
  track_case: Generated<boolean>;
  track_project: Generated<boolean>;
  track_capital_source: Generated<boolean>;
  track_cashflow: Generated<boolean>;
  is_foreign_currency: Generated<boolean>;
  track_product: Generated<boolean>;
  track_internal_debt: Generated<boolean>;
  is_vat: Generated<boolean>;
  is_debt: Generated<boolean>;
  is_loan: Generated<boolean>;
  always_increase: Generated<boolean>;
  is_ledger: Generated<boolean>;
  is_cost: Generated<boolean>;
  is_active: Generated<boolean>;
  created_at: TimestampDefault;
}

export interface PartnersTable {
  id: Generated<string>;
  tenant_id: string;
  code: string;
  name: Generated<string>;
  kind: Generated<string>;
  tax_code: string | null;
  address: string | null;
  email: string | null;
  phone: string | null;
  created_at: TimestampDefault;
  updated_at: TimestampDefault;
  group_code: string | null;
  is_active: Generated<boolean>;
  payment_term_days: number | null;
  credit_limit: ColumnType<string | null, number | string | null | undefined, number | string | null>;
  note: Generated<string>;
  contact_name: Generated<string>;
  bank_account_no: Generated<string>;
  bank_account_holder: Generated<string>;
  bank_name: Generated<string>;
  max_open_docs: number | null;
  mobile: Generated<string>;
  fax: Generated<string>;
  website: Generated<string>;
  position: Generated<string>;
  company_name: Generated<string>;
  company_address: Generated<string>;
  short_name: Generated<string>;
  manager_code: string | null;
  branch_code: string | null;
  created_by: Generated<string>;
  birth_date: DateOnly | null;
  gender: Generated<string>;
  alias: Generated<string>;
  is_prospect: Generated<boolean>;
  customer_type: Generated<string>;
  also_kinds: Generated<string[]>;
}

export interface PartnerGroupsTable {
  id: Generated<string>;
  tenant_id: string;
  code: string;
  name: string;
  parent_code: string | null;
  kind: Generated<string>;
  note: Generated<string>;
  is_active: Generated<boolean>;
}

export interface TaxCodesTable {
  id: Generated<string>;
  tenant_id: string;
  code: string;
  name: string;
  rate: Numeric;
  direction: string;
  account_code: string | null;
  report_group: string;
  is_active: Generated<boolean>;
}

export interface ProductPostingGroupsTable {
  id: Generated<string>;
  tenant_id: string;
  code: string;
  name: string;
  inventory_account: string;
  cogs_account: string;
  revenue_account: string;
  discount_account: string | null;
  sales_return_account: string;
  is_default: Generated<boolean>;
}

export interface ProductsTable {
  id: Generated<string>;
  tenant_id: string;
  sku: string;
  name: Generated<string>;
  unit: Generated<string>;
  posting_group_code: string | null;
  tax_out_code: string | null;
  tax_in_code: string | null;
  updated_at: TimestampDefault;
  brand_code: string | null;
  industry_code: string | null;
  group_code: string | null;
  type_code: string | null;
  is_active: Generated<boolean>;
  source_system: Generated<string>;
  note: Generated<string>;
  excise_rate: string | null;
  barcode: Generated<string>;
  image_url: Generated<string>;
  description: Generated<string>;
  weight_kg: string | null;
  origin: Generated<string>;
  is_main: Generated<boolean>;
  is_under_24m: Generated<boolean>;
  no_sale: Generated<boolean>;
  export_adjust: Generated<boolean>;
  is_kct: Generated<boolean>;
  track_identifier: Generated<boolean>;
  /** Mã hàng cha (họ mã 1 cấp). */
  parent_sku: string | null;
  parent_manual: Generated<boolean>;
}

export interface ProductUnitsTable {
  id: Generated<string>;
  tenant_id: string;
  sku: string;
  unit: string;
  ratio: Generated<string>;
  is_default: Generated<boolean>;
  is_purchase_default: Generated<boolean>;
  weight_kg: string | null;
  note: Generated<string>;
  updated_at: TimestampDefault;
}

export interface UnitNamesTable {
  id: Generated<string>;
  tenant_id: string;
  name: string;
  note: Generated<string>;
  source: Generated<string>;
  is_active: Generated<boolean>;
  created_by: Generated<string>;
  updated_by: Generated<string>;
  created_at: TimestampDefault;
  updated_at: TimestampDefault;
}

export interface PriceListsTable {
  id: Generated<string>;
  tenant_id: string;
  code: string;
  name: Generated<string>;
  is_company: Generated<boolean>;
  is_active: Generated<boolean>;
  note: Generated<string>;
  updated_at: TimestampDefault;
}

export interface PriceListBranchesTable {
  tenant_id: string;
  branch_code: string;
  price_list_code: string;
  updated_at: TimestampDefault;
}

export interface ProductPricesTable {
  id: Generated<string>;
  tenant_id: string;
  price_list_code: string;
  sku: string;
  unit: string;
  price: string | null;
  is_default_unit: Generated<boolean>;
  note: Generated<string>;
  updated_at: TimestampDefault;
}

export interface ItemClassesTable {
  id: Generated<string>;
  tenant_id: string;
  kind: string;
  code: string;
  name: string;
  parent_code: string | null;
  is_active: Generated<boolean>;
  sku_code: Generated<string>;
  updated_at: TimestampDefault;
}

export interface PostingReasonsTable {
  id: Generated<string>;
  tenant_id: string;
  code: string;
  name: string;
  kind: string;
  counter_account: string | null;
  revenue_account: string | null;
  expense_account: string | null;
  cashflow_code: string | null;
  flags: JsonDefault;
  is_active: Generated<boolean>;
}

export interface PaymentMethodsTable {
  id: Generated<string>;
  tenant_id: string;
  code: string;
  name: string;
  account_code: string;
  bank_account_code: string | null;
  is_receivable: Generated<boolean>;
  is_active: Generated<boolean>;
  note: Generated<string>;
  sort_order: number | null;
  discount_rate: string | null;
  partner_code: string | null;
}

export interface BankAccountsTable {
  id: Generated<string>;
  tenant_id: string;
  code: string;
  bank_name: string;
  bank_branch: Generated<string>;
  account_no: string;
  holder: Generated<string>;
  account_code: string;
  branch_code: string | null;
  currency: Generated<string>;
  note: Generated<string>;
  is_active: Generated<boolean>;
  bank_address: Generated<string>;
  bank_phone: Generated<string>;
  contact: Generated<string>;
}

export interface PostingDefaultsTable {
  tenant_id: string;
  key: string;
  account_code: string;
}

export interface DimensionsTable {
  id: Generated<string>;
  tenant_id: string;
  kind: string;
  code: string;
  name: string;
  parent_code: string | null;
  note: Generated<string>;
  extra: JsonDefault;
  is_active: Generated<boolean>;
}

export interface ContractSchedulesTable {
  id: Generated<string>;
  tenant_id: string;
  contract_code: string;
  seq: number;
  due_date: DateOnly;
  amount: Numeric;
  tax_amount: ColumnType<string, number | string | undefined, number | string>;
  description: Generated<string>;
  status: Generated<string>;
  paid_date: ColumnType<string | null, string | null | undefined, string | null>;
  paid_ref: Generated<string>;
  updated_by: Generated<string>;
  updated_at: TimestampDefault;
}
