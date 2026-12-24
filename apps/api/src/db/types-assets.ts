/** Bảng tài sản cố định, công cụ dụng cụ. */
import type { ColumnType, Generated } from 'kysely';
import type { DateOnly, Numeric, TimestampDefault } from './types-columns.js';

export interface AssetCategoriesTable {
  id: Generated<string>;
  tenant_id: string;
  code: string;
  name: string;
  kind: string;
  asset_account: string | null;
  depreciation_account: string;
  expense_account: string;
  useful_life_months: number | null;
  parent_code: string | null;
  is_active: Generated<boolean>;
}

export interface AssetsTable {
  id: Generated<string>;
  tenant_id: string;
  code: string;
  name: string;
  kind: string;
  category_id: string | null;
  branch_id: string;
  unit: Generated<string>;
  quantity: ColumnType<string, number | string | undefined, number | string>;
  acquired_date: ColumnType<string | null, string | null | undefined, string | null>;
  start_date: DateOnly;
  original_cost: Numeric;
  useful_life_months: number;
  monthly_amount: ColumnType<string | null, number | string | null | undefined, number | string | null>;
  opening_accumulated: ColumnType<string, number | string | undefined, number | string>;
  opening_as_of: ColumnType<string | null, string | null | undefined, string | null>;
  asset_account: string | null;
  depreciation_account: string;
  expense_account: string;
  cost_item_code: string | null;
  department_code: string | null;
  contract_code: ColumnType<string | null, string | null | undefined, string | null>;
  specs: ColumnType<unknown, string | undefined, string>;
  photo: ColumnType<string | null, string | null | undefined, string | null>;
  tool_group_code: ColumnType<string | null, string | null | undefined, string | null>;
  usage_purpose_code: ColumnType<string | null, string | null | undefined, string | null>;
  depreciable_amount: ColumnType<string | null, number | string | null | undefined, number | string | null>;
  tax_monthly_amount: ColumnType<string | null, number | string | null | undefined, number | string | null>;
  opening_remaining_months: ColumnType<number | null, number | null | undefined, number | null>;
  status: Generated<string>;
  disposed_date: ColumnType<string | null, string | null | undefined, string | null>;
  note: Generated<string>;
  created_at: TimestampDefault;
  updated_at: TimestampDefault;
}

export interface AssetDepreciationsTable {
  id: Generated<string>;
  tenant_id: string;
  asset_id: string;
  year: number;
  month: number;
  amount: Numeric;
  covers_from: ColumnType<number | null, number | null | undefined, number | null>;
  event_id: string | null;
  computed_at: TimestampDefault;
}

export interface AssetAllocationsTable {
  id: Generated<string>;
  asset_id: string;
  line_no: number;
  percent: Numeric;
  branch_id: string | null;
  expense_account: string;
  cost_item_code: string | null;
  department_code: string | null;
  contract_code: string | null;
}

export interface AssetEventsTable {
  id: Generated<string>;
  tenant_id: string;
  asset_id: string;
  kind: string;
  event_date: DateOnly;
  doc_no: Generated<string>;
  payload: ColumnType<Record<string, unknown>, string | undefined, string>;
  note: Generated<string>;
  created_by: Generated<string>;
  created_at: TimestampDefault;
}

export interface AssetDepreciationOverridesTable {
  id: Generated<string>;
  asset_id: string;
  year: number;
  month: number;
  amount: Numeric;
  reason: string;
  updated_by: Generated<string>;
  updated_at: TimestampDefault;
}
