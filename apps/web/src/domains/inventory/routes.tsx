/**
 * Màn hình của phân hệ Kho. Đường dẫn là duy nhất trong cả phần mềm: menu phân hệ khác trỏ tới cũng mở đúng màn này.
 * Thêm màn: một dòng lazyPage + một <Route> ở đây, mục menu ở menu.ts cùng thư mục.
 */
import { Route } from 'react-router-dom';
import { lazyPage } from '@/lib/lazyPage';

const StockTransferPage = lazyPage(() => import('./stock-transfer/StockTransferPage'), 'StockTransferPage');
const CostingPage = lazyPage(() => import('./inventory/InventoryPages'), 'CostingPage');
const ItemLedgerPage = lazyPage(() => import('./inventory/InventoryPages'), 'ItemLedgerPage');
const StockMovementPage = lazyPage(() => import('./inventory/InventoryPages'), 'StockMovementPage');
const GrossProfitPage = lazyPage(() => import('./reports/GoodsReportPages'), 'GrossProfitPage');
const ProfitByDepartmentPage = lazyPage(() => import('./reports/GoodsReportPages'), 'ProfitByDepartmentPage');
const StockTransfersPage = lazyPage(() => import('./reports/GoodsReportPages'), 'StockTransfersPage');

export const inventoryRoutes = (
  <>
    <Route path="inventory/stock-transfers" element={<StockTransferPage />} />
    <Route path="operations/costing" element={<CostingPage />} />
    <Route path="reports/stock-movement" element={<StockMovementPage />} />
    <Route path="reports/item-ledger" element={<ItemLedgerPage />} />
    <Route path="sales/gross-profit" element={<GrossProfitPage />} />
    <Route path="reports/stock-transfers" element={<StockTransfersPage />} />
    <Route path="reports/store-results" element={<ProfitByDepartmentPage />} />
  </>
);
