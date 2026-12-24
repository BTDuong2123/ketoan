/** Bảng hệ thống: đơn vị, người dùng, khoá API, nhật ký, cấp số, mẫu in, chữ ký. */
import type { ColumnType, Generated } from 'kysely';
import type { JsonDefault, TimestampDefault, JsonNullable, DateOnly } from './types-columns.js';

export interface TenantsTable {
  id: Generated<string>;
  code: string;
  name: string;
  tax_code: string | null;
  address: string | null;
  phone: string | null;
  settings: JsonDefault;
  is_active: Generated<boolean>;
  created_at: TimestampDefault;
}

export interface UsersTable {
  id: Generated<string>;
  tenant_id: string;
  email: string;
  full_name: string;
  password_hash: string;
  role: string;
  is_active: Generated<boolean>;
  last_login_at: ColumnType<Date | null, Date | string | null | undefined, Date | string | null>;
  /** Số phiên bản phiên đăng nhập (0031): vé mang số khác bị từ chối. */
  session_version: Generated<number>;
  created_at: TimestampDefault;
}

export interface ApiKeysTable {
  id: Generated<string>;
  tenant_id: string;
  name: string;
  key_prefix: string;
  key_hash: string;
  scopes: Generated<string[]>;
  last_used_at: ColumnType<Date | null, Date | string | null | undefined, Date | string | null>;
  revoked_at: ColumnType<Date | null, Date | string | null | undefined, Date | string | null>;
  created_at: TimestampDefault;
}

export interface AccountingUnitsTable {
  id: Generated<string>;
  tenant_id: string;
  code: string;
  name: string;
}

export interface AuditLogsTable {
  id: Generated<string>;
  tenant_id: string;
  actor: string;
  action: string;
  object_type: string;
  object_id: string | null;
  before_data: JsonNullable;
  after_data: JsonNullable;
  created_at: TimestampDefault;
}

export interface DocumentSignaturesTable {
  id: Generated<string>;
  tenant_id: string;
  event_id: string;
  version: number;
  role: string;
  signer: string;
  signer_name: string;
  signed_at: TimestampDefault;
  revoked_at: Date | null;
  revoked_by: string | null;
}

export interface PrintTemplateSettingsTable {
  id: Generated<string>;
  tenant_id: string;
  template_code: string;
  scope: string;
  scope_ref: Generated<string>;
  is_enabled: Generated<boolean>;
  is_default: Generated<boolean>;
  overrides: ColumnType<Record<string, unknown>, string | undefined, string>;
  updated_by: Generated<string>;
  updated_at: TimestampDefault;
}

export interface CatalogTombstonesTable {
  id: Generated<string>;
  tenant_id: string;
  entity: 'product' | 'unit' | 'price' | 'price_list' | 'group';
  key: string;
  deleted_at: TimestampDefault;
}

export interface LedgerEntrySequencesTable {
  tenant_id: string;
  year: number;
  last_no: Generated<number>;
}

export interface ReferenceDocumentsTable {
  id: Generated<string>;
  tenant_id: string;
  kind: string;
  doc_key: string;
  doc_no: string;
  doc_date: DateOnly;
  partner_id: string | null;
  branch_code: Generated<string>;
  total: ColumnType<string, number | string | undefined, number | string>;
  due_date: ColumnType<string | null, string | null | undefined, string | null>;
  description: Generated<string>;
  source_system: Generated<string>;
  payload: JsonDefault<unknown>;
  status: Generated<string>;
  used_event_id: string | null;
  received_at: TimestampDefault;
  updated_at: TimestampDefault;
}

export interface DocumentSequencesTable {
  tenant_id: string;
  doc_type: string;
  year: number;
  last_no: Generated<number>;
}

export interface SchemaMigrationsTable {
  name: string;
  applied_at: TimestampDefault;
}
