/**
 * Màn hình của phân hệ Bán hàng. Đường dẫn là duy nhất trong cả phần mềm: menu phân hệ khác trỏ tới cũng mở đúng màn này.
 * Thêm màn: một dòng lazyPage + một <Route> ở đây, mục menu ở menu.ts cùng thư mục.
 */
import { Route } from 'react-router-dom';
import { lazyPage } from '@/lib/lazyPage';

const SalesReturnPage = lazyPage(() => import('./sale-documents/SaleDocumentPages'), 'SalesReturnPage');
const SaleDocumentsPage = lazyPage(() => import('./sale-documents/SaleDocumentPages'), 'SaleDocumentsPage');
const SalesDetailPage = lazyPage(() => import('./sales/SalesDetailPage'), 'SalesDetailPage');
const SalesPaymentsPage = lazyPage(() => import('./sales/SalesPaymentsPage'), 'SalesPaymentsPage');
const SalesReceiptsPage = lazyPage(() => import('./sales/SalesReceiptsPage'), 'SalesReceiptsPage');
const SalesSummaryPage = lazyPage(() => import('./sales/SalesSummaryPage'), 'SalesSummaryPage');

export const salesRoutes = (
  <>
    <Route path="sales/sale-documents" element={<SaleDocumentsPage />} />
    <Route path="sales/returns" element={<SalesReturnPage />} />
    <Route path="sales/reports" element={<SalesDetailPage />} />
    <Route path="sales/summary" element={<SalesSummaryPage />} />
    <Route path="sales/receipts" element={<SalesPaymentsPage />} />
    <Route path="sales/sales-receipts" element={<SalesReceiptsPage />} />
  </>
);
