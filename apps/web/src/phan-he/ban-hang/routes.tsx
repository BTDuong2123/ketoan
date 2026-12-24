/**
 * Màn hình của phân hệ Bán hàng. Đường dẫn là duy nhất trong cả phần mềm: menu phân hệ khác trỏ tới cũng mở đúng màn này.
 * Thêm màn: một dòng lazyPage + một <Route> ở đây, mục menu ở menu.ts cùng thư mục.
 */
import { Route } from 'react-router-dom';
import { lazyPage } from '@/lib/lazyPage';

const HangBanTraLaiPage = lazyPage(() => import('./phieu-ban/PhieuBanPages'), 'HangBanTraLaiPage');
const PhieuBanPage = lazyPage(() => import('./phieu-ban/PhieuBanPages'), 'PhieuBanPage');
const SalesDetailPage = lazyPage(() => import('./sales/SalesDetailPage'), 'SalesDetailPage');
const SalesPaymentsPage = lazyPage(() => import('./sales/SalesPaymentsPage'), 'SalesPaymentsPage');
const SalesReceiptsPage = lazyPage(() => import('./sales/SalesReceiptsPage'), 'SalesReceiptsPage');
const SalesSummaryPage = lazyPage(() => import('./sales/SalesSummaryPage'), 'SalesSummaryPage');

export const banHangRoutes = (
  <>
    <Route path="ban-hang/phieu-ban" element={<PhieuBanPage />} />
    <Route path="ban-hang/tra-lai" element={<HangBanTraLaiPage />} />
    <Route path="ban-hang/bao-cao" element={<SalesDetailPage />} />
    <Route path="ban-hang/tong-hop" element={<SalesSummaryPage />} />
    <Route path="ban-hang/thu-tien" element={<SalesPaymentsPage />} />
    <Route path="ban-hang/thu-tien-ban-hang" element={<SalesReceiptsPage />} />
  </>
);
