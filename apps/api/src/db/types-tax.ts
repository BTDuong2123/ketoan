/** Bảng thuế: hoá đơn, tờ khai, người nộp thuế. */
import type { ColumnType, Generated } from 'kysely';
import type { DateOnly, Numeric, TimestampDefault, JsonDefault } from './types-columns.js';

export interface AuthorityInvoicesTable {
  id: Generated<string>;
  tenant_id: string;
  direction: string;
  seller_tax_code: Generated<string>;
  seller_name: Generated<string>;
  buyer_tax_code: Generated<string>;
  buyer_name: Generated<string>;
  invoice_form: Generated<string>;
  invoice_serial: string;
  invoice_no: string;
  invoice_date: DateOnly;
  total_before_tax: Numeric;
  total_tax: Numeric;
  total_amount: Numeric;
  status_text: Generated<string>;
  status: Generated<string>;
  check_result: Generated<string>;
  source: string;
  file_name: Generated<string>;
  reference_doc_key: string | null;
  imported_by: string;
  imported_at: TimestampDefault;
}

export interface RiskyTaxpayersTable {
  id: Generated<string>;
  tenant_id: string;
  tax_code: string;
  name: Generated<string>;
  risk: string;
  effective_date: DateOnly | null;
  source: Generated<string>;
  note: Generated<string>;
  updated_by: string;
  updated_at: TimestampDefault;
}

export interface TaxInvoicesTable {
  id: Generated<string>;
  tenant_id: string;
  branch_id: string;
  direction: string;
  event_id: string;
  doc_type: string;
  doc_no: string;
  doc_date: DateOnly;
  invoice_no: string;
  invoice_serial: Generated<string>;
  invoice_form: Generated<string>;
  invoice_date: DateOnly;
  status: Generated<string>;
  partner_id: string | null;
  buyer_name: Generated<string>;
  buyer_tax_code: Generated<string>;
  buyer_address: Generated<string>;
  total_before_tax: Numeric;
  total_tax: Numeric;
  sign: Generated<number>;
  created_at: TimestampDefault;
  declare_date: ColumnType<string | null, string | null | undefined, string | null>;
  deductible: Generated<boolean>;
  payment_ref: Generated<string>;
  /** Cột sinh tự động = kỳ kê khai nếu có, không thì ngày hoá đơn. */
  period_date: ColumnType<string, never, never>;
}

export interface TaxInfoPatchesTable {
  id: Generated<string>;
  tenant_id: string;
  event_id: string;
  invoice: JsonDefault;
  declare_month: ColumnType<string | null, string | null | undefined, string | null>;
  deductible: Generated<boolean>;
  payment_ref: Generated<string>;
  note: Generated<string>;
  updated_by: Generated<string>;
  updated_at: TimestampDefault;
}

export interface TaxInvoiceLinesTable {
  id: Generated<string>;
  tax_invoice_id: string;
  line_no: number;
  sku: Generated<string>;
  name: Generated<string>;
  unit: Generated<string>;
  qty: Numeric;
  amount_before_tax: Numeric;
  tax_code: string;
  tax_rate: Numeric;
  report_group: string;
  tax_amount: Numeric;
}

export interface VatReturnsTable {
  id: Generated<string>;
  tenant_id: string;
  period_kind: string;
  year: number;
  period: number;
  scope: Generated<string>;
  status: Generated<string>;
  values: ColumnType<Record<string, number>, string, string>;
  manual: ColumnType<Record<string, number>, string | undefined, string>;
  updated_by: Generated<string>;
  updated_at: TimestampDefault;
  revision: Generated<number>;
  supplement: ColumnType<Record<string, unknown> | null, string | null | undefined, string | null>;
}

export interface CitReturnsTable {
  id: Generated<string>;
  tenant_id: string;
  year: number;
  status: Generated<string>;
  values: ColumnType<Record<string, number>, string, string>;
  manual: ColumnType<Record<string, number>, string | undefined, string>;
  updated_by: Generated<string>;
  updated_at: TimestampDefault;
}

export interface TaxpayerProfilesTable {
  tenant_id: string;
  data: JsonDefault;
  updated_by: Generated<string>;
  updated_at: TimestampDefault;
}

export interface LongTermBalancesTable {
  id: Generated<string>;
  tenant_id: string;
  as_of: DateOnly;
  account_code: string;
  partner_id: string | null;
  amount: Numeric;
  note: Generated<string>;
  updated_at: TimestampDefault;
}
