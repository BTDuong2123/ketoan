/**
 * Khai báo kiểu cho từng bảng — Kysely dùng để kiểm tra câu truy vấn lúc biên dịch.
 *
 * Khi thêm cột/bảng trong migrations/*.sql, PHẢI cập nhật file này cho khớp.
 * Quy ước:
 *   Generated<T>  cột có giá trị mặc định ở database (không bắt buộc khi insert)
 *   numeric       PostgreSQL trả về chuỗi (để không mất chính xác) → khai báo string,
 *                 đổi sang number ở tầng repository bằng toNumber().
 */
import type { Insertable, Selectable } from 'kysely';
import type { TenantsTable, UsersTable, ApiKeysTable, AccountingUnitsTable, AuditLogsTable, DocumentSignaturesTable, CatalogTombstonesTable, LedgerEntrySequencesTable, DocumentSequencesTable, ReferenceDocumentsTable, PrintTemplateSettingsTable, SchemaMigrationsTable } from './types-he-thong.js';
import type { BranchesTable, WarehousesTable, AccountsTable, PartnersTable, TaxCodesTable, ProductPostingGroupsTable, ProductsTable, PostingReasonsTable, PaymentMethodsTable, BankAccountsTable, PostingDefaultsTable, PartnerGroupsTable, ItemClassesTable, ProductUnitsTable, PriceListsTable, PriceListBranchesTable, ProductPricesTable, DimensionsTable, ContractSchedulesTable, UnitNamesTable } from './types-danh-muc.js';
import type { FiscalPeriodsTable, PeriodLocksTable, PeriodLockEventsTable, CashPlansTable, CostNormsTable, AccountingEventsTable, PostingLogTable, AccountingEventVersionsTable, LedgerEntriesTable, LedgerLinesTable, LedgerBalancesDailyTable, LedgerLinksTable, CashTransferConfirmationsTable, ClosingRulesTable, ClosingRuleVersionsTable, VoucherTemplatesTable, DebtItemsTable, PaymentRequestsTable, PaymentRequestSettingsTable, DebtAllocationsTable, VoucherRecurrencesTable, VoucherRecurrenceRunsTable } from './types-so-cai.js';
import type { AuthorityInvoicesTable, RiskyTaxpayersTable, TaxInvoicesTable, TaxInfoPatchesTable, TaxInvoiceLinesTable, VatReturnsTable, CitReturnsTable, TaxpayerProfilesTable, LongTermBalancesTable } from './types-thue.js';
import type { SalesLinesTable, SalesPaymentsTable, InventoryMovementsTable, InventoryCostsTable, PurchaseDocumentsTable, PurchasePoliciesTable, PurchaseAttachmentsTable, SupplierProductsTable, SupplierInvoicesTable, SupplierInvoiceLinesTable, SupplierItemAliasesTable, StockLevelsTable, StockSkuSettingsTable, StockMaxRequestsTable, OrderFormulasTable, TransferRequestsTable } from './types-kho-mua-ban.js';
import type { AssetCategoriesTable, AssetsTable, AssetDepreciationsTable, AssetAllocationsTable, AssetEventsTable, AssetDepreciationOverridesTable } from './types-tai-san.js';

export { type TenantsTable, type UsersTable, type ApiKeysTable, type AccountingUnitsTable, type AuditLogsTable, type DocumentSignaturesTable, type PrintTemplateSettingsTable, type CatalogTombstonesTable, type LedgerEntrySequencesTable, type ReferenceDocumentsTable, type DocumentSequencesTable, type SchemaMigrationsTable } from './types-he-thong.js';
export { type BranchesTable, type WarehousesTable, type AccountsTable, type PartnersTable, type PartnerGroupsTable, type TaxCodesTable, type ProductPostingGroupsTable, type ProductsTable, type ProductUnitsTable, type UnitNamesTable, type PriceListsTable, type PriceListBranchesTable, type ProductPricesTable, type ItemClassesTable, type PostingReasonsTable, type PaymentMethodsTable, type BankAccountsTable, type PostingDefaultsTable, type DimensionsTable, type ContractSchedulesTable } from './types-danh-muc.js';
export { type FiscalPeriodsTable, type CashPlansTable, type CostNormsTable, type PeriodLockEventsTable, type PeriodLocksTable, type PostingLogTable, type AccountingEventsTable, type AccountingEventVersionsTable, type LedgerEntriesTable, type LedgerLinesTable, type LedgerLinksTable, type LedgerBalancesDailyTable, type CashTransferConfirmationsTable, type DebtItemsTable, type DebtAllocationsTable, type PaymentRequestsTable, type PaymentRequestSettingsTable, type VoucherTemplatesTable, type VoucherRecurrencesTable, type VoucherRecurrenceRunsTable, type ClosingRulesTable, type ClosingRuleVersionsTable } from './types-so-cai.js';
export { type AuthorityInvoicesTable, type RiskyTaxpayersTable, type TaxInvoicesTable, type TaxInfoPatchesTable, type TaxInvoiceLinesTable, type VatReturnsTable, type CitReturnsTable, type TaxpayerProfilesTable, type LongTermBalancesTable } from './types-thue.js';
export { type SupplierInvoicesTable, type SupplierInvoiceLinesTable, type SupplierItemAliasesTable, type SupplierProductsTable, type StockLevelsTable, type StockSkuSettingsTable, type StockMaxRequestsTable, type OrderFormulasTable, type TransferRequestsTable, type SalesLinesTable, type InventoryMovementsTable, type InventoryCostsTable, type SalesPaymentsTable, type PurchaseDocumentsTable, type PurchasePoliciesTable, type PurchaseAttachmentsTable } from './types-kho-mua-ban.js';
export { type AssetCategoriesTable, type AssetsTable, type AssetDepreciationsTable, type AssetAllocationsTable, type AssetEventsTable, type AssetDepreciationOverridesTable } from './types-tai-san.js';

/** Toàn bộ cơ sở dữ liệu. */
export interface Database {
  tenants: TenantsTable;
  users: UsersTable;
  api_keys: ApiKeysTable;
  accounting_units: AccountingUnitsTable;
  branches: BranchesTable;
  warehouses: WarehousesTable;
  audit_logs: AuditLogsTable;
  accounts: AccountsTable;
  fiscal_periods: FiscalPeriodsTable;
  period_locks: PeriodLocksTable;
  period_lock_events: PeriodLockEventsTable;
  authority_invoices: AuthorityInvoicesTable;
  document_signatures: DocumentSignaturesTable;
  cash_plans: CashPlansTable;
  cost_norms: CostNormsTable;
  risky_taxpayers: RiskyTaxpayersTable;
  partners: PartnersTable;
  tax_codes: TaxCodesTable;
  product_posting_groups: ProductPostingGroupsTable;
  products: ProductsTable;
  posting_reasons: PostingReasonsTable;
  payment_methods: PaymentMethodsTable;
  bank_accounts: BankAccountsTable;
  posting_defaults: PostingDefaultsTable;
  accounting_events: AccountingEventsTable;
  posting_log: PostingLogTable;
  accounting_event_versions: AccountingEventVersionsTable;
  ledger_entries: LedgerEntriesTable;
  ledger_lines: LedgerLinesTable;
  ledger_balances_daily: LedgerBalancesDailyTable;
  ledger_links: LedgerLinksTable;
  tax_invoices: TaxInvoicesTable;
  partner_groups: PartnerGroupsTable;
  item_classes: ItemClassesTable;
  product_units: ProductUnitsTable;
  price_lists: PriceListsTable;
  price_list_branches: PriceListBranchesTable;
  product_prices: ProductPricesTable;
  catalog_tombstones: CatalogTombstonesTable;
  tax_info_patches: TaxInfoPatchesTable;
  cash_transfer_confirmations: CashTransferConfirmationsTable;
  tax_invoice_lines: TaxInvoiceLinesTable;
  sales_lines: SalesLinesTable;
  sales_payments: SalesPaymentsTable;
  inventory_movements: InventoryMovementsTable;
  inventory_costs: InventoryCostsTable;
  asset_categories: AssetCategoriesTable;
  assets: AssetsTable;
  asset_depreciations: AssetDepreciationsTable;
  asset_allocations: AssetAllocationsTable;
  asset_events: AssetEventsTable;
  asset_depreciation_overrides: AssetDepreciationOverridesTable;
  vat_returns: VatReturnsTable;
  cit_returns: CitReturnsTable;
  taxpayer_profiles: TaxpayerProfilesTable;
  long_term_balances: LongTermBalancesTable;
  ledger_entry_sequences: LedgerEntrySequencesTable;
  document_sequences: DocumentSequencesTable;
  closing_rules: ClosingRulesTable;
  closing_rule_versions: ClosingRuleVersionsTable;
  dimensions: DimensionsTable;
  contract_schedules: ContractSchedulesTable;
  voucher_templates: VoucherTemplatesTable;
  debt_items: DebtItemsTable;
  reference_documents: ReferenceDocumentsTable;
  payment_requests: PaymentRequestsTable;
  purchase_documents: PurchaseDocumentsTable;
  purchase_policies: PurchasePoliciesTable;
  purchase_attachments: PurchaseAttachmentsTable;
  supplier_products: SupplierProductsTable;
  supplier_invoices: SupplierInvoicesTable;
  supplier_invoice_lines: SupplierInvoiceLinesTable;
  supplier_item_aliases: SupplierItemAliasesTable;
  stock_levels: StockLevelsTable;
  stock_sku_settings: StockSkuSettingsTable;
  print_template_settings: PrintTemplateSettingsTable;
  stock_max_requests: StockMaxRequestsTable;
  order_formulas: OrderFormulasTable;
  transfer_requests: TransferRequestsTable;
  unit_names: UnitNamesTable;
  payment_request_settings: PaymentRequestSettingsTable;
  debt_allocations: DebtAllocationsTable;
  voucher_recurrences: VoucherRecurrencesTable;
  voucher_recurrence_runs: VoucherRecurrenceRunsTable;
  schema_migrations: SchemaMigrationsTable;
}

export type Account = Selectable<AccountsTable>;
export type Branch = Selectable<BranchesTable>;
export type Partner = Selectable<PartnersTable>;
export type TaxCode = Selectable<TaxCodesTable>;
export type PostingReason = Selectable<PostingReasonsTable>;
export type PaymentMethod = Selectable<PaymentMethodsTable>;
export type ProductPostingGroup = Selectable<ProductPostingGroupsTable>;
export type AccountingEventRow = Selectable<AccountingEventsTable>;
export type LedgerEntryRow = Selectable<LedgerEntriesTable>;
export type LedgerLineInsert = Insertable<LedgerLinesTable>;
