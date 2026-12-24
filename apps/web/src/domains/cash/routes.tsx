/**
 * Màn hình của phân hệ Quỹ. Đường dẫn là duy nhất trong cả phần mềm: menu phân hệ khác trỏ tới cũng mở đúng màn này.
 * Thêm màn: một dòng lazyPage + một <Route> ở đây, mục menu ở menu.ts cùng thư mục.
 */
import { Route } from 'react-router-dom';
import { lazyPage } from '@/lib/lazyPage';

const PaymentRequestsPage = lazyPage(() => import('./debts/PaymentRequestsPage'), 'PaymentRequestsPage');

export const cashRoutes = (
  <>
    <Route path="debts/payment-requests" element={<PaymentRequestsPage />} />
  </>
);
