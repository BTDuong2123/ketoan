/**
 * Danh sách màn hình sau khi đăng nhập (đường dẫn → màn). Mỗi thẻ làm việc dựng các route này
 * với đường dẫn riêng của thẻ (xem layout/TabWorkspace.tsx), nên nhiều màn mở cùng lúc được.
 */
import { Navigate, Route } from 'react-router-dom';
import { LauncherPage, ModuleHomePage } from './features/launcher/LauncherPage';
import { keToanRoutes } from './phan-he/ke-toan/routes';
import { quyRoutes } from './phan-he/quy/routes';
import { banHangRoutes } from './phan-he/ban-hang/routes';
import { khoRoutes } from './phan-he/kho/routes';
import { taiSanRoutes } from './phan-he/tai-san/routes';
import { thueRoutes } from './phan-he/thue/routes';
import { muaHangRoutes } from './phan-he/mua-hang/routes';
import { apiRoutes } from './phan-he/api/routes';
import { ADDIN_ROUTES } from './addins/registry';
import { lazyPage } from '@/lib/lazyPage';

const ExportAdjustPage = lazyPage(() => import('./features/documents/ExportAdjustPage'), 'ExportAdjustPage');
const ChiNhanhLamViecPage = lazyPage(() => import('./features/system/ChiNhanhLamViecPage'), 'ChiNhanhLamViecPage');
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
    <Route path="chung-tu" element={<DocumentsPage />} />
    <Route path="quy/phieu-chuyen-tien" element={<CashTransfersPage />} />
    <Route path="so-cai/but-toan" element={<EntriesPage />} />
    <Route path="tien-ich/chung-tu-ke-toan" element={<AccountingVouchersPage key="all" mode="all" />} />
    <Route path="tien-ich/ct-mat-lien-ket" element={<AccountingVouchersPage key="unlinked" mode="unlinked" />} />
    <Route path="tien-ich/ct-lech-than-chi-tiet" element={<AccountingVouchersPage key="unbalanced" mode="unbalanced" />} />
    <Route path="tien-ich/ct-lech-phieu-goc" element={<AccountingVouchersPage key="source-diff" mode="source-diff" />} />
    {/* key khác nhau để chuyển giữa các màn dùng chung thành phần thì dựng lại, không giữ ô lọc cũ */}
    <Route path="nghiep-vu/phieu-thu" element={<VouchersPage key="receipt" type="receipt" />} />
    <Route path="nghiep-vu/phieu-chi" element={<VouchersPage key="payment" type="payment" />} />
    <Route path="nghiep-vu/phieu-bao-no" element={<VouchersPage key="bank_payment" type="bank_payment" />} />
    <Route path="nghiep-vu/phieu-bao-co" element={<VouchersPage key="bank_receipt" type="bank_receipt" />} />
    <Route path="nghiep-vu/phieu-ke-toan" element={<VouchersPage key="manual" type="manual" />} />
    <Route path="danh-muc/khoan-muc" element={<DimensionsPage key="cost_item" kind="cost_item" />} />
    <Route path="danh-muc/hop-dong" element={<DimensionsPage key="contract" kind="contract" />} />
    <Route path="danh-muc/bo-phan" element={<DimensionsPage key="department" kind="department" />} />
    <Route path="danh-muc/nhan-vien" element={<DimensionsPage key="employee" kind="employee" />} />
    <Route path="danh-muc/vu-viec" element={<DimensionsPage key="case" kind="case" />} />
    <Route path="danh-muc/du-an" element={<DimensionsPage key="project" kind="project" />} />
    <Route path="danh-muc/nguon-von" element={<DimensionsPage key="capital_source" kind="capital_source" />} />
    <Route path="danh-muc/tai-khoan" element={<AccountsPage />} />
    <Route path="danh-muc/chi-nhanh" element={<BranchesPage />} />
    <Route path="danh-muc/kho" element={<WarehousesPage />} />
    <Route path="danh-muc/don-vi-tinh" element={<UnitNamesPage />} />
    <Route path="danh-muc/doi-tuong" element={<PartnersPage />} />
    <Route path="danh-muc/khach-hang" element={<PartnersPage key="customer" fixedKind="customer" />} />
    <Route path="danh-muc/nha-cung-cap" element={<PartnersPage key="supplier" fixedKind="supplier" />} />
    <Route path="danh-muc/nhom-doi-tuong" element={<PartnerGroupsPage />} />
    <Route path="danh-muc/ngan-hang" element={<BankAccountsPage />} />
    <Route path="danh-muc/mat-hang" element={<ProductsPage />} />
    <Route path="danh-muc/nhom-ccdc" element={<DimensionsPage key="tool_group" kind="tool_group" />} />
    <Route path="danh-muc/muc-dich-su-dung" element={<DimensionsPage key="usage_purpose" kind="usage_purpose" />} />
    <Route path="nghiep-vu/but-toan-mau" element={<VoucherTemplatesPage />} />
    <Route path="nghiep-vu/but-toan-lap" element={<VoucherRecurrencesPage />} />
    <Route path="nghiep-vu/can-tru-cong-no" element={<OffsetPage />} />
    <Route path="ban-hang/xuat-dieu-chinh" element={<ExportAdjustPage />} />
    <Route path="tien-ich/du-lieu-goc" element={<DefaultDataPage />} />
    <Route path="cau-hinh/don-vi" element={<TenantPage />} />
    <Route path="cau-hinh/mau-in" element={<PrintTemplatesPage />} />
    <Route path="he-thong/chi-nhanh-lam-viec" element={<ChiNhanhLamViecPage />} />
    <Route path="danh-muc/phan-loai-hang" element={<ItemClassesPage />} />
    <Route path="danh-muc/bang-gia" element={<PriceListsPage />} />
    <Route path="bao-cao/lich-thanh-toan-hop-dong" element={<ContractSchedulesPage />} />
    <Route path="danh-muc/loai-thue" element={<TaxCodesPage />} />
    <Route path="cau-hinh/ly-do" element={<ReasonsPage />} />
    <Route path="cau-hinh/nhom-hach-toan" element={<ProductAccountsPage />} />
    <Route path="cau-hinh/hinh-thuc-thanh-toan" element={<PaymentMethodsPage />} />
    <Route path="cau-hinh/tai-khoan-ngam-dinh" element={<DefaultsPage />} />
    <Route path="cau-hinh/nguoi-dung" element={<UsersPage />} />
    <Route path="cau-hinh/khoa-api" element={<ApiKeysPage />} />
    <Route path="tien-ich/add-in" element={<AddInsPage />} />
    <Route path="tien-ich/huong-dan" element={<GuidesPage />} />
    <Route path="tien-ich/can-cu" element={<LegalDocsPage />} />
    <Route path="tien-ich/kien-truc" element={<ArchitecturePage />} />
    {ADDIN_ROUTES.map((r) => (
      <Route key={r.path} path={r.path.replace(/^\//, '')} element={r.element} />
    ))}
    {keToanRoutes}
    {quyRoutes}
    {banHangRoutes}
    {khoRoutes}
    {taiSanRoutes}
    {thueRoutes}
    {muaHangRoutes}
    {apiRoutes}
    <Route path="*" element={<Navigate to="/" replace />} />
  </>
);
