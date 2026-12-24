/**
 * Danh sách màn hình sau khi đăng nhập (đường dẫn → màn). Mỗi thẻ làm việc dựng các route này
 * với đường dẫn riêng của thẻ (xem layout/TabWorkspace.tsx), nên nhiều màn mở cùng lúc được.
 */
import { Route } from 'react-router-dom';
import { LauncherPage, ModuleHomePage } from './features/launcher/LauncherPage';
import { accountingRoutes } from './domains/accounting/routes';
import { cashRoutes } from './domains/cash/routes';
import { salesRoutes } from './domains/sales/routes';
import { inventoryRoutes } from './domains/inventory/routes';
import { assetsRoutes } from './domains/assets/routes';
import { taxRoutes } from './domains/tax/routes';
import { purchasingRoutes } from './domains/purchasing/routes';
import { apiRoutes } from './domains/api/routes';
import { ADDIN_ROUTES } from './addins/registry';
import { lazyPage } from '@/lib/lazyPage';

const ExportAdjustPage = lazyPage(() => import('./features/documents/ExportAdjustPage'), 'ExportAdjustPage');
const WorkBranchPage = lazyPage(() => import('./features/system/WorkBranchPage'), 'WorkBranchPage');
const PrintTemplatesPage = lazyPage(() => import('./features/system/PrintTemplatesPage'), 'PrintTemplatesPage');
const DefaultDataPage = lazyPage(() => import('./features/flow/DefaultDataPages'), 'DefaultDataPage');
const DocumentsPage = lazyPage(() => import('./features/documents/DocumentsPage'), 'DocumentsPage');
const CashTransfersPage = lazyPage(() => import('./features/documents/CashTransfersPage'), 'CashTransfersPage');
const EntriesPage = lazyPage(() => import('./features/ledger/EntriesPage'), 'EntriesPage');
const AccountingVouchersPage = lazyPage(() => import('./features/ledger/AccountingVouchersPage'), 'AccountingVouchersPage');
const AccountsPage = lazyPage(() => import('./features/catalog/AccountsPage'), 'AccountsPage');
const BranchesPage = lazyPage(() => import('./features/catalog/BranchesPage'), 'BranchesPage');
const WarehousesPage = lazyPage(() => import('./features/catalog/WarehousesPage'), 'WarehousesPage');
const UnitNamesPage = lazyPage(() => import('./features/catalog/UnitNamesPage'), 'UnitNamesPage');
const PartnerGroupsPage = lazyPage(() => import('./features/catalog/PartnersPage'), 'PartnerGroupsPage');
const PartnersPage = lazyPage(() => import('./features/catalog/PartnersPage'), 'PartnersPage');
const BankAccountsPage = lazyPage(() => import('./features/catalog/BankAccountsPage'), 'BankAccountsPage');
const ContractSchedulesPage = lazyPage(() => import('./features/catalog/ContractSchedulesPage'), 'ContractSchedulesPage');
const ItemClassesPage = lazyPage(() => import('./features/catalog/ProductsPage'), 'ItemClassesPage');
const ProductsPage = lazyPage(() => import('./features/catalog/ProductsPage'), 'ProductsPage');
const PriceListsPage = lazyPage(() => import('./features/catalog/PriceListsPage'), 'PriceListsPage');
const VoucherRecurrencesPage = lazyPage(() => import('./features/vouchers/TemplatesPage'), 'VoucherRecurrencesPage');
const VoucherTemplatesPage = lazyPage(() => import('./features/vouchers/TemplatesPage'), 'VoucherTemplatesPage');
const OffsetPage = lazyPage(() => import('./features/vouchers/OffsetPage'), 'OffsetPage');
const TenantPage = lazyPage(() => import('./features/system/TenantPage'), 'TenantPage');
const TaxCodesPage = lazyPage(() => import('./features/catalog/TaxCodesPage'), 'TaxCodesPage');
const ReasonsPage = lazyPage(() => import('./features/posting/ReasonsPage'), 'ReasonsPage');
const ProductAccountsPage = lazyPage(() => import('./features/posting/ProductAccountsPage'), 'ProductAccountsPage');
const PaymentMethodsPage = lazyPage(() => import('./features/posting/PaymentMethodsPage'), 'PaymentMethodsPage');
const DefaultsPage = lazyPage(() => import('./features/posting/DefaultsPage'), 'DefaultsPage');
const VouchersPage = lazyPage(() => import('./features/vouchers/VouchersPage'), 'VouchersPage');
const DimensionsPage = lazyPage(() => import('./features/catalog/DimensionsPage'), 'DimensionsPage');
const UsersPage = lazyPage(() => import('./features/access/UsersPage'), 'UsersPage');
const ApiKeysPage = lazyPage(() => import('./features/access/ApiKeysPage'), 'ApiKeysPage');
const AddInsPage = lazyPage(() => import('./features/system/AddInsPage'), 'AddInsPage');
const GuidesPage = lazyPage(() => import('./features/system/GuidesPage'), 'GuidesPage');
const LegalDocsPage = lazyPage(() => import('./features/system/LegalDocsPage'), 'LegalDocsPage');
const ArchitecturePage = lazyPage(() => import('./features/system/ArchitecturePage'), 'ArchitecturePage');

export const pageRoutes = (
  <>
    <Route path="/" element={<LauncherPage />} />
    <Route path="/app/:key" element={<ModuleHomePage />} />
    <Route path="documents" element={<DocumentsPage />} />
    <Route path="cash/cash-transfers" element={<CashTransfersPage />} />
    <Route path="ledger/entries" element={<EntriesPage />} />
    <Route path="utilities/accounting-vouchers" element={<AccountingVouchersPage key="all" mode="all" />} />
    <Route path="utilities/unlinked-documents" element={<AccountingVouchersPage key="unlinked" mode="unlinked" />} />
    <Route path="utilities/line-mismatch-documents" element={<AccountingVouchersPage key="unbalanced" mode="unbalanced" />} />
    <Route path="utilities/source-mismatch-documents" element={<AccountingVouchersPage key="source-diff" mode="source-diff" />} />
    {/* key khác nhau để chuyển giữa các màn dùng chung thành phần thì dựng lại, không giữ ô lọc cũ */}
    <Route path="operations/cash-receipts" element={<VouchersPage key="receipt" type="receipt" />} />
    <Route path="operations/cash-payments" element={<VouchersPage key="payment" type="payment" />} />
    <Route path="operations/bank-payments" element={<VouchersPage key="bank_payment" type="bank_payment" />} />
    <Route path="operations/bank-receipts" element={<VouchersPage key="bank_receipt" type="bank_receipt" />} />
    <Route path="operations/manual-vouchers" element={<VouchersPage key="manual" type="manual" />} />
    <Route path="catalogs/cost-items" element={<DimensionsPage key="cost_item" kind="cost_item" />} />
    <Route path="catalogs/contracts" element={<DimensionsPage key="contract" kind="contract" />} />
    <Route path="catalogs/departments" element={<DimensionsPage key="department" kind="department" />} />
    <Route path="catalogs/employees" element={<DimensionsPage key="employee" kind="employee" />} />
    <Route path="catalogs/cases" element={<DimensionsPage key="case" kind="case" />} />
    <Route path="catalogs/projects" element={<DimensionsPage key="project" kind="project" />} />
    <Route path="catalogs/capital-sources" element={<DimensionsPage key="capital_source" kind="capital_source" />} />
    <Route path="catalogs/accounts" element={<AccountsPage />} />
    <Route path="catalogs/branches" element={<BranchesPage />} />
    <Route path="catalogs/warehouses" element={<WarehousesPage />} />
    <Route path="catalogs/units" element={<UnitNamesPage />} />
    <Route path="catalogs/partners" element={<PartnersPage />} />
    <Route path="catalogs/customers" element={<PartnersPage key="customer" fixedKind="customer" />} />
    <Route path="catalogs/suppliers" element={<PartnersPage key="supplier" fixedKind="supplier" />} />
    <Route path="catalogs/partner-groups" element={<PartnerGroupsPage />} />
    <Route path="catalogs/bank-accounts" element={<BankAccountsPage />} />
    <Route path="catalogs/products" element={<ProductsPage />} />
    <Route path="catalogs/tool-groups" element={<DimensionsPage key="tool_group" kind="tool_group" />} />
    <Route path="catalogs/usage-purposes" element={<DimensionsPage key="usage_purpose" kind="usage_purpose" />} />
    <Route path="operations/entry-templates" element={<VoucherTemplatesPage />} />
    <Route path="operations/entry-listing" element={<VoucherRecurrencesPage />} />
    <Route path="operations/debt-offset" element={<OffsetPage />} />
    <Route path="sales/adjustment-issues" element={<ExportAdjustPage />} />
    <Route path="utilities/default-data" element={<DefaultDataPage />} />
    <Route path="configuration/organization" element={<TenantPage />} />
    <Route path="configuration/print-templates" element={<PrintTemplatesPage />} />
    <Route path="system/work-branch" element={<WorkBranchPage />} />
    <Route path="catalogs/product-categories" element={<ItemClassesPage />} />
    <Route path="catalogs/price-lists" element={<PriceListsPage />} />
    <Route path="reports/contract-payment-schedule" element={<ContractSchedulesPage />} />
    <Route path="catalogs/tax-codes" element={<TaxCodesPage />} />
    <Route path="configuration/posting-reasons" element={<ReasonsPage />} />
    <Route path="configuration/item-classes" element={<ProductAccountsPage />} />
    <Route path="configuration/payment-methods" element={<PaymentMethodsPage />} />
    <Route path="configuration/default-accounts" element={<DefaultsPage />} />
    <Route path="configuration/users" element={<UsersPage />} />
    <Route path="configuration/api-keys" element={<ApiKeysPage />} />
    <Route path="utilities/add-in" element={<AddInsPage />} />
    <Route path="utilities/guide" element={<GuidesPage />} />
    <Route path="utilities/legal-basis" element={<LegalDocsPage />} />
    <Route path="utilities/architecture" element={<ArchitecturePage />} />
    {ADDIN_ROUTES.map((r) => (
      <Route key={r.path} path={r.path.replace(/^\//, '')} element={r.element} />
    ))}
    {accountingRoutes}
    {cashRoutes}
    {salesRoutes}
    {inventoryRoutes}
    {assetsRoutes}
    {taxRoutes}
    {purchasingRoutes}
    {apiRoutes}
    {/* Không tự chuyển về trang chủ: thẻ ẩn có địa chỉ lạ sẽ kéo mọi màn khác về theo. */}
    <Route path="*" element={<div className="empty">Không tìm thấy trang này. Chọn chức năng ở menu bên trái.</div>} />
  </>
);
