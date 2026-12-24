/** Bảng sổ sách: chứng từ nguồn, bút toán, kỳ kế toán, công nợ theo khoản, kết chuyển, kế hoạch. */
import type { ColumnType, Generated } from 'kysely';
import type { DateOnly, Numeric, TimestampDefault, Json, Timestamp, JsonDefault } from './types-columns.js';

export interface FiscalPeriodsTable {
  id: Generated<string>;
  tenant_id: string;
  year: number;
  month: number;
  start_date: DateOnly;
  end_date: DateOnly;
}

export interface CashPlansTable {
  id: Generated<string>;
  tenant_id: string;
  period: string;
  branch_id: string | null;
  direction: string;
  cost_item_code: string | null;
  partner_id: string | null;
  due_date: DateOnly | null;
  description: Generated<string>;
  amount: Numeric;
  source: Generated<string>;
  source_ref: string | null;
  updated_by: string;
  updated_at: TimestampDefault;
}

export interface CostNormsTable {
  id: Generated<string>;
  tenant_id: string;
  period: string;
  branch_id: string | null;
  department_code: string | null;
  cost_item_code: string;
  amount: Numeric;
  note: Generated<string>;
  updated_by: string;
  updated_at: TimestampDefault;
}

export interface PeriodLockEventsTable {
  id: Generated<string>;
  tenant_id: string;
  period_id: string;
  branch_id: string | null;
  doc_type: string;
  action: 'lock' | 'unlock';
  reason: string | null;
  actor: string;
  actor_name: string;
  created_at: TimestampDefault;
}

export interface PeriodLocksTable {
  id: Generated<string>;
  tenant_id: string;
  period_id: string;
  branch_id: string | null;
  doc_type: Generated<string>;
  locked_by: string;
  locked_at: TimestampDefault;
}

export interface PostingLogTable {
  id: Generated<string>;
  tenant_id: string;
  event_id: string;
  doc_type: string;
  doc_no: string;
  version: number;
  action: 'receive' | 'post' | 'repost' | 'error' | 'cancel' | 'cancel_request' | 'unpost';
  entry_ids: ColumnType<string[], string[] | undefined, string[]>;
  reversed: Generated<number>;
  total: Numeric | null;
  message: string | null;
  actor: string;
  created_at: TimestampDefault;
}

export interface AccountingEventsTable {
  id: Generated<string>;
  tenant_id: string;
  source_system: Generated<string>;
  doc_key: string;
  version: Generated<number>;
  doc_type: string;
  branch_id: string;
  doc_no: string;
  doc_date: DateOnly;
  partner_id: string | null;
  invoice_no: string | null;
  total: Numeric;
  payload: Json<unknown>;
  status: Generated<string>;
  error_code: string | null;
  error_message: string | null;
  received_at: TimestampDefault;
  posted_at: ColumnType<Date | null, Date | string | null | undefined, Date | string | null>;
  created_by: ColumnType<string | null, string | null | undefined, string | null>;
  posted_version: ColumnType<number | null, number | null | undefined, number | null>;
  cancel_requested_at: ColumnType<Date | null, Date | string | null | undefined, Date | string | null>;
  cancel_reason: string | null;
}

export interface AccountingEventVersionsTable {
  id: Generated<string>;
  event_id: string;
  version: number;
  payload: Json<unknown>;
  received_at: Timestamp;
}

export interface LedgerEntriesTable {
  id: Generated<string>;
  tenant_id: string;
  branch_id: string;
  period_id: string;
  entry_no: string;
  doc_type: string;
  event_id: string | null;
  event_version: number | null;
  doc_no: string;
  invoice_no: string | null;
  doc_date: DateOnly;
  posting_date: DateOnly;
  reason_code: string | null;
  partner_id: string | null;
  description: Generated<string>;
  total: Numeric;
  status: Generated<string>;
  reverses_entry_id: string | null;
  content_hash: string | null;
  /** Mã băm phần số liệu (migration 0062). */
  body_hash: ColumnType<string | null, string | null | undefined, string | null>;
  is_reversal: Generated<boolean>;
  created_by: string;
  created_at: TimestampDefault;
}

export interface LedgerLinesTable {
  id: Generated<string>;
  entry_id: string;
  tenant_id: string;
  branch_id: string;
  posting_date: DateOnly;
  line_no: number;
  pair_no: number;
  account_code: string;
  debit: Numeric;
  credit: Numeric;
  partner_id: string | null;
  tax_code: string | null;
  part: string;
  product_sku: string | null;
  description: Generated<string>;
  source_line_key: string | null;
  dims: JsonDefault;
  /** Dòng giá vốn chờ tính giá: 'debit' | 'credit' (bên ghi số tiền). Xem migration 0059. */
  cost_fill: ColumnType<string | null, string | null | undefined, string | null>;
}

export interface LedgerLinksTable {
  id: Generated<string>;
  tenant_id: string;
  entry_id: string;
  target_entry_id: string;
  link_type: string;
  reason: Generated<string>;
  created_by: Generated<string>;
  created_at: TimestampDefault;
}

export interface LedgerBalancesDailyTable {
  tenant_id: string;
  branch_id: string;
  account_code: string;
  posting_date: DateOnly;
  partner_id: string;
  debit: Numeric;
  credit: Numeric;
}

export interface CashTransferConfirmationsTable {
  id: Generated<string>;
  tenant_id: string;
  event_id: string;
  amount: Numeric;
  to_branch_code: string;
  to_bank_code: Generated<string>;
  note: Generated<string>;
  confirmed_by: Generated<string>;
  confirmed_at: TimestampDefault;
}

export interface DebtItemsTable {
  id: Generated<string>;
  tenant_id: string;
  event_id: string;
  partner_id: string;
  account_code: string;
  side: string;
  amount: Numeric;
  settled_amount: ColumnType<string, number | string | undefined, number | string>;
  branch_id: string;
  doc_no: string;
  doc_date: DateOnly;
  due_date: DateOnly;
  updated_at: TimestampDefault;
}

export interface DebtAllocationsTable {
  id: Generated<string>;
  tenant_id: string;
  debit_item_id: string;
  credit_item_id: string;
  amount: Numeric;
  alloc_date: ColumnType<string, string | undefined, string>;
  is_auto: Generated<boolean>;
  note: Generated<string>;
  created_by: Generated<string>;
  created_at: TimestampDefault;
}

export interface PaymentRequestsTable {
  id: Generated<string>;
  tenant_id: string;
  request_no: string;
  request_date: DateOnly;
  branch_code: string;
  partner_id: string;
  amount: Numeric;
  due_date: ColumnType<string | null, string | null | undefined, string | null>;
  method: Generated<string>;
  debit_account: string | null;
  description: Generated<string>;
  source_ref: Generated<string>;
  items: JsonDefault<unknown>;
  contract_schedule_id: string | null;
  status: Generated<string>;
  levels_required: Generated<number>;
  created_by: Generated<string>;
  created_by_name: Generated<string>;
  submitted_at: ColumnType<Date | null, Date | string | null | undefined, Date | string | null>;
  approved1_by: string | null;
  approved1_at: ColumnType<Date | null, Date | string | null | undefined, Date | string | null>;
  approved2_by: string | null;
  approved2_at: ColumnType<Date | null, Date | string | null | undefined, Date | string | null>;
  rejected_by: string | null;
  rejected_reason: Generated<string>;
  paid_event_id: string | null;
  created_at: TimestampDefault;
  updated_at: TimestampDefault;
}

export interface PaymentRequestSettingsTable {
  tenant_id: string;
  second_level_from: ColumnType<string | null, number | string | null | undefined, number | string | null>;
  updated_by: Generated<string>;
  updated_at: TimestampDefault;
}

export interface VoucherTemplatesTable {
  id: Generated<string>;
  tenant_id: string;
  code: string;
  name: string;
  doc_type: string;
  voucher: Json;
  is_active: Generated<boolean>;
  updated_by: Generated<string>;
  updated_at: TimestampDefault;
}

export interface VoucherRecurrencesTable {
  id: Generated<string>;
  tenant_id: string;
  template_code: string;
  name: Generated<string>;
  frequency: string;
  day_of_month: number;
  start_month: string;
  end_month: string | null;
  branch_code: string | null;
  is_active: Generated<boolean>;
  updated_by: Generated<string>;
  updated_at: TimestampDefault;
}

export interface VoucherRecurrenceRunsTable {
  id: Generated<string>;
  tenant_id: string;
  recurrence_id: string;
  period: string;
  document_id: string;
  created_by: Generated<string>;
  created_at: TimestampDefault;
}

export interface ClosingRulesTable {
  id: Generated<string>;
  tenant_id: string;
  seq: number;
  from_account: string;
  to_account: string;
  mode: string;
  description: Generated<string>;
  is_active: Generated<boolean>;
  include_opening: Generated<boolean>;
}

export interface ClosingRuleVersionsTable {
  tenant_id: string;
  version: number;
  rules: Json<unknown>;
  note: Generated<string>;
  created_by: string;
  created_by_name: Generated<string>;
  created_at: TimestampDefault;
}
