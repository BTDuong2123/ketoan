/**
 * Màn hình của phân hệ Mua hàng. Đường dẫn là duy nhất trong cả phần mềm: menu phân hệ khác trỏ tới cũng mở đúng màn này.
 * Thêm màn: một dòng lazyPage + một <Route> ở đây, mục menu ở menu.ts cùng thư mục.
 */
import { Navigate, Route, useLocation } from 'react-router-dom';
import { lazyPage } from '@/lib/lazyPage';

const PurchaseOverviewPage = lazyPage(() => import('./overview/PurchaseOverviewPage'), 'PurchaseOverviewPage');
const PurchaseDocumentsPage = lazyPage(() => import('./documents/PurchaseDocumentsPage'), 'PurchaseDocumentsPage');
const StockLedgerByProductPage = lazyPage(() => import('./stock-reports/StockReportPages'), 'StockLedgerByProductPage');
const StockByProductPage = lazyPage(() => import('./stock-reports/StockReportPages'), 'StockByProductPage');
const PoliciesPage = lazyPage(() => import('./policies/PoliciesPage'), 'PoliciesPage');
const PolicyDetailPage = lazyPage(() => import('./policies/PolicyDetailPage'), 'PolicyDetailPage');
const CreditLimitsPage = lazyPage(() => import('./credit-limits/CreditLimitsPage'), 'CreditLimitsPage');
const RebatesPage = lazyPage(() => import('./rebates/RebatesPage'), 'RebatesPage');
const CostAllocationPage = lazyPage(() => import('./cost-allocation/CostAllocationPage'), 'CostAllocationPage');
const LotExpiryPage = lazyPage(() => import('./lots/LotExpiryPage'), 'LotExpiryPage');
const GiftsPage = lazyPage(() => import('./gifts/GiftsPage'), 'GiftsPage');
const PurchaseLogPage = lazyPage(() => import('./logs/PurchaseLogPage'), 'PurchaseLogPage');
const OrderReconcilePage = lazyPage(() => import('./order-reconcile/OrderReconcilePage'), 'OrderReconcilePage');
const PurchaseSettingsPage = lazyPage(() => import('./settings/PurchaseSettingsPage'), 'PurchaseSettingsPage');
const SuppliersPage = lazyPage(() => import('./suppliers/SuppliersPage'), 'SuppliersPage');
const SupplierProfilePage = lazyPage(() => import('./suppliers/SupplierProfilePage'), 'SupplierProfilePage');
const OrderPlanningPage = lazyPage(() => import('./order-planning/OrderPlanningPage'), 'OrderPlanningPage');
const DatabasePage = lazyPage(() => import('./database/DatabasePage'), 'DatabasePage');
const BranchHierarchyPage = lazyPage(() => import('./max-stock/BranchHierarchyPage'), 'BranchHierarchyPage');
const InitialDataPage = lazyPage(() => import('./initial-data/InitialDataPage'), 'InitialDataPage');
const MaxStockPage = lazyPage(() => import('./max-stock/MaxStockPage'), 'MaxStockPage');
const MaxRequestPage = lazyPage(() => import('./max-stock/MaxRequestPage'), 'MaxRequestPage');
const OrderFormulaPage = lazyPage(() => import('./max-stock/OrderFormulaPage'), 'OrderFormulaPage');
const ShopTransferPage = lazyPage(() => import('./max-stock/ShopTransferPage'), 'ShopTransferPage');
const SupplierInvoicesPage = lazyPage(() => import('./invoices/SupplierInvoicesPage'), 'SupplierInvoicesPage');

export const purchasingRoutes = (
  <>
    <Route path="purchasing/suppliers" element={<SuppliersPage />} />
    <Route path="purchasing/suppliers/:code" element={<SupplierProfilePage />} />
    <Route path="purchasing/order-planning" element={<OrderPlanningPage />} />
    <Route path="purchasing/max-stock" element={<MaxStockPage />} />
    <Route path="purchasing/max-requests" element={<MaxRequestPage />} />
    <Route path="purchasing/shop-transfers" element={<ShopTransferPage />} />
    <Route path="purchasing/order-formula" element={<OrderFormulaPage />} />
    <Route path="purchasing/branch-hierarchy" element={<BranchHierarchyPage />} />
    <Route path="purchasing/initial-data" element={<InitialDataPage />} />
    <Route path="purchasing/overview" element={<PurchaseOverviewPage />} />
    {/* MH03 Chứng từ mua hàng đã gộp vào MH11 Tổng hợp mua hàng — liên kết cũ (?mo, ?moi, ?loai…) chuyển sang, giữ tham số */}
    <Route path="purchasing/documents" element={<RedirectToSummary />} />
    <Route path="purchasing/supplier-invoices" element={<SupplierInvoicesPage />} />
    <Route path="purchasing/policies" element={<PoliciesPage />} />
    <Route path="purchasing/policy-detail" element={<PolicyDetailPage />} />
    <Route path="purchasing/credit-limits" element={<CreditLimitsPage />} />
    <Route path="purchasing/rebates" element={<RebatesPage />} />
    <Route path="purchasing/cost-allocation" element={<CostAllocationPage />} />
    <Route path="purchasing/lot-expiry" element={<LotExpiryPage />} />
    <Route path="purchasing/gifts" element={<GiftsPage />} />
    <Route path="purchasing/logs" element={<PurchaseLogPage />} />
    <Route path="purchasing/summary" element={<PurchaseDocumentsPage key="summary" report="summary" />} />
    <Route path="purchasing/reports" element={<PurchaseDocumentsPage key="reports" report="reports" />} />
    <Route path="purchasing/stock-ledger" element={<StockLedgerByProductPage />} />
    <Route path="purchasing/stock-on-hand" element={<StockByProductPage />} />
    <Route path="purchasing/reconcile" element={<OrderReconcilePage />} />
    <Route path="purchasing/settings" element={<PurchaseSettingsPage />} />
    <Route path="purchasing/database" element={<DatabasePage />} />
    {/* Đường dẫn cũ (màn nhập nhanh dữ liệu giả, đã bỏ) → màn chứng từ mua hàng */}
    <Route path="purchasing/purchase-form" element={<Navigate to="/purchasing/summary" replace />} />
    <Route path="purchasing/supplier-payments" element={<Navigate to="/purchasing/summary" replace />} />
  </>
);

function RedirectToSummary() {
  const { search } = useLocation();
  return <Navigate to={{ pathname: '/purchasing/summary', search }} replace />;
}
