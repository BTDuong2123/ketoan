/** Bảng bán hàng, kho, giá vốn, mua hàng. */
import type { ColumnType, Generated } from 'kysely';
import type { TimestampDefault, DateOnly, Numeric, JsonDefault } from './types-columns.js';

/** Hoá đơn đầu vào của NCC (0030). */
export interface SupplierInvoicesTable {
  id: Generated<string>;
  tenant_id: string;
  partner_code: string;
  invoice_form: Generated<string>;
  invoice_series: Generated<string>;
  invoice_no: string;
  invoice_date: ColumnType<string | null, string | null | undefined, string | null>;
  seller_tax_code: Generated<string>;
  seller_name: Generated<string>;
  buyer_tax_code: Generated<string>;
  total_before_tax: ColumnType<string, string | number | undefined, string | number>;
  total_discount: ColumnType<string, string | number | undefined, string | number>;
  total_tax: ColumnType<string, string | number | undefined, string | number>;
  total: ColumnType<string, string | number | undefined, string | number>;
  source: Generated<string>;
  status: Generated<string>;
  data: ColumnType<unknown, string | undefined, string>;
  note: Generated<string>;
  created_by: Generated<string>;
  updated_by: Generated<string>;
  created_at: TimestampDefault;
  updated_at: TimestampDefault;
  cancelled_by: ColumnType<string | null, string | null | undefined, string | null>;
  cancelled_at: ColumnType<Date | null, Date | string | null | undefined, Date | string | null>;
  cancel_reason: ColumnType<string | null, string | null | undefined, string | null>;
}

/** Dòng hàng hoá đơn NCC (0030). */
export interface SupplierInvoiceLinesTable {
  id: Generated<string>;
  tenant_id: string;
  invoice_id: string;
  line_no: number;
  supplier_sku: Generated<string>;
  supplier_name: Generated<string>;
  supplier_unit: Generated<string>;
  qty: ColumnType<string, string | number | undefined, string | number>;
  price: ColumnType<string, string | number | undefined, string | number>;
  discount_amount: ColumnType<string, string | number | undefined, string | number>;
  amount: ColumnType<string, string | number | undefined, string | number>;
  tax_rate: ColumnType<string | null, string | number | null | undefined, string | number | null>;
  tax_amount: ColumnType<string, string | number | undefined, string | number>;
  is_gift: Generated<boolean>;
  sku: ColumnType<string | null, string | null | undefined, string | null>;
  unit: ColumnType<string | null, string | null | undefined, string | null>;
  match_source: Generated<string>;
  data: ColumnType<unknown, string | undefined, string>;
}

/** Nhận diện mã hàng NCC — dữ liệu học (0030). */
export interface SupplierItemAliasesTable {
  id: Generated<string>;
  tenant_id: string;
  partner_code: string;
  supplier_sku: Generated<string>;
  supplier_name: Generated<string>;
  supplier_name_key: Generated<string>;
  supplier_unit: Generated<string>;
  sku: string;
  unit: string;
  hits: Generated<number>;
  source: Generated<string>;
  last_seen_at: TimestampDefault;
  created_by: Generated<string>;
  updated_by: Generated<string>;
  created_at: TimestampDefault;
  updated_at: TimestampDefault;
}

export interface SupplierProductsTable {
  id: Generated<string>;
  tenant_id: string;
  partner_code: string | null;
  sku: string;
  unit: string;
  is_default_unit: Generated<boolean>;
  supplier_sku: Generated<string>;
  price: ColumnType<string | null, string | null | undefined, string | null>;
  price_includes_vat: Generated<boolean>;
  warn_pct: Generated<string>;
  valid_from: ColumnType<string | null, string | null | undefined, string | null>;
  valid_to: ColumnType<string | null, string | null | undefined, string | null>;
  note: Generated<string>;
  is_active: Generated<boolean>;
  is_demo: Generated<boolean>;
  created_by: Generated<string>;
  updated_by: Generated<string>;
  created_at: TimestampDefault;
  updated_at: TimestampDefault;
  /** Tên hàng bên NCC. */
  supplier_name: Generated<string>;
}

/** Tồn max / min theo chi nhánh – kho – mã (0020). */
export interface StockLevelsTable {
  id: Generated<string>;
  tenant_id: string;
  branch_code: string;
  warehouse_code: Generated<string>;
  sku: string;
  max_qty: ColumnType<string, string | number, string | number>;
  min_qty: ColumnType<string, string | number | undefined, string | number>;
  source: Generated<string>;
  note: Generated<string>;
  updated_by: Generated<string>;
  created_at: TimestampDefault;
  updated_at: TimestampDefault;
}

export interface StockSkuSettingsTable {
  tenant_id: string;
  sku: string;
  window_days: number | null;
  cover_days: ColumnType<string | null, string | number | null | undefined, string | number | null>;
  transfer_mode: Generated<string>;
  note: Generated<string>;
  updated_by: Generated<string>;
  updated_at: TimestampDefault;
}

export interface StockMaxRequestsTable {
  id: Generated<string>;
  tenant_id: string;
  code: string;
  kind: Generated<string>;
  branch_code: string;
  parent_code: Generated<string>;
  status: Generated<string>;
  title: Generated<string>;
  note: Generated<string>;
  source: Generated<string>;
  data: ColumnType<unknown, string, string>;
  created_by: Generated<string>;
  approved_by: Generated<string>;
  approved_at: ColumnType<Date | null, Date | string | null | undefined, Date | string | null>;
  created_at: TimestampDefault;
  updated_at: TimestampDefault;
}

export interface OrderFormulasTable {
  tenant_id: string;
  branch_code: string;
  config: ColumnType<unknown, string, string>;
  updated_by: Generated<string>;
  updated_at: TimestampDefault;
}

export interface TransferRequestsTable {
  id: Generated<string>;
  tenant_id: string;
  code: string;
  from_branch: string;
  from_warehouse: Generated<string>;
  to_branch: string;
  to_warehouse: Generated<string>;
  status: Generated<string>;
  note: Generated<string>;
  data: ColumnType<unknown, string, string>;
  created_by: Generated<string>;
  done_by: Generated<string>;
  done_at: ColumnType<Date | null, Date | string | null | undefined, Date | string | null>;
  created_at: TimestampDefault;
  updated_at: TimestampDefault;
}

/** View (migration 0053): dòng hàng chứng từ bán / trả lại đã ghi sổ, đọc từ payload. Chỉ đọc. */
export interface SalesLinesTable {
  id: Generated<string>;
  tenant_id: string;
  event_id: string;
  branch_id: string;
  partner_id: string | null;
  doc_date: DateOnly;
  sign: number;
  line_no: number;
  sku: Generated<string>;
  name: Generated<string>;
  unit: Generated<string>;
  qty: Numeric;
  unit_price: Numeric;
  amount_before_tax: Numeric;
  discount: Numeric;
  tax_code: Generated<string>;
  tax_amount: Numeric;
  is_gift: Generated<boolean>;
  cost: ColumnType<string | null, number | string | null | undefined, number | string | null>;
}

export interface InventoryMovementsTable {
  id: Generated<string>;
  /** Không tính vào đơn giá bình quân (quà KM người tiêu dùng). */
  exclude_cost: Generated<boolean>;
  tenant_id: string;
  event_id: string;
  branch_id: string;
  doc_type: string;
  doc_date: DateOnly;
  line_no: number;
  kind: string;
  sku: string;
  name: Generated<string>;
  unit: Generated<string>;
  warehouse_code: Generated<string>;
  qty: Numeric;
  amount: ColumnType<string | null, number | string | null | undefined, number | string | null>;
  counter_branch_id: string | null;
  reason_code: string | null;
  is_gift: Generated<boolean>;
  priced_at_sale: Generated<boolean>;
}

export interface InventoryCostsTable {
  id: Generated<string>;
  tenant_id: string;
  cost_group: Generated<string>;
  year: number;
  month: number;
  sku: string;
  opening_qty: Numeric;
  opening_value: Numeric;
  in_qty: Numeric;
  in_value: Numeric;
  unit_cost: Numeric;
  out_qty: Numeric;
  closing_qty: Numeric;
  closing_value: Numeric;
  /** Tồn cuối phần quà KM người tiêu dùng (giá 0), nằm trong closing_qty. */
  gift_qty: ColumnType<string, number | string | undefined, number | string>;
  computed_at: Generated<Date>;
  /** computed = tính bình quân; import = nhập từ Excel giá vốn tháng (migration 0061). */
  cost_source: Generated<string>;
}

/** View (migration 0053): thanh toán của chứng từ bán / trả lại đã ghi sổ, đọc từ payload. Chỉ đọc. */
export interface SalesPaymentsTable {
  id: Generated<string>;
  tenant_id: string;
  event_id: string;
  branch_id: string;
  doc_date: DateOnly;
  sign: number;
  method_code: string;
  amount: Numeric;
}

/** Chứng từ mua hàng (phân hệ Mua hàng, 0010). */
export interface PurchaseDocumentsTable {
  id: Generated<string>;
  tenant_id: string;
  kind: string;
  status: Generated<string>;
  doc_no: string;
  doc_date: DateOnly;
  branch_code: string;
  partner_code: string;
  brand_code: string | null;
  invoice_no: string | null;
  invoice_serial: Generated<string>;
  invoice_date: ColumnType<string | null, string | null | undefined, string | null>;
  due_date: ColumnType<string | null, string | null | undefined, string | null>;
  total_before_tax: ColumnType<string, number | string | undefined, number | string>;
  total_tax: ColumnType<string, number | string | undefined, number | string>;
  total: ColumnType<string, number | string | undefined, number | string>;
  ref_ids: ColumnType<string[], string[] | undefined, string[]>;
  revision: Generated<number>;
  links: JsonDefault<unknown>;
  data: JsonDefault<unknown>;
  is_demo: Generated<boolean>;
  created_by: Generated<string>;
  created_by_name: Generated<string>;
  approved_by: string | null;
  approved_at: ColumnType<Date | null, Date | string | null | undefined, Date | string | null>;
  created_at: TimestampDefault;
  updated_at: TimestampDefault;
}

/** Chính sách mua hàng (0010). */
export interface PurchasePoliciesTable {
  id: Generated<string>;
  tenant_id: string;
  code: string;
  kind: string;
  name: string;
  scope: JsonDefault<unknown>;
  valid_from: ColumnType<string | null, string | null | undefined, string | null>;
  valid_to: ColumnType<string | null, string | null | undefined, string | null>;
  priority: Generated<number>;
  rule: JsonDefault<unknown>;
  is_active: Generated<boolean>;
  is_demo: Generated<boolean>;
  updated_by: Generated<string>;
  created_by: Generated<string>;
  created_at: TimestampDefault;
  updated_at: TimestampDefault;
}

export interface PurchaseAttachmentsTable {
  id: Generated<string>;
  tenant_id: string;
  owner_type: string;
  owner_id: string;
  kind: Generated<string>;
  file_name: string;
  mime: Generated<string>;
  size: Generated<string>;
  path: string;
  note: Generated<string>;
  uploaded_by: Generated<string>;
  created_at: TimestampDefault;
}
