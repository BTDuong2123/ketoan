/**
 * Màn hình của phân hệ API. Đường dẫn dùng tiền tố /tich-hop (KHÔNG dùng /api — /api/... là đường gọi máy chủ).
 */
import { Route } from 'react-router-dom';
import { lazyPage } from '@/lib/lazyPage';

const ApiConsolePage = lazyPage(() => import('./console/ApiConsolePage'), 'ApiConsolePage');
const ApiGuidePage = lazyPage(() => import('./guide/ApiGuidePage'), 'ApiGuidePage');
const DataSourcePage = lazyPage(() => import('./data-source/DataSourcePage'), 'DataSourcePage');

export const apiRoutes = (
  <>
    <Route path="integration/api-console" element={<ApiConsolePage />} />
    <Route path="integration/guide" element={<ApiGuidePage />} />
    <Route path="integration/data-source" element={<DataSourcePage />} />
  </>
);
