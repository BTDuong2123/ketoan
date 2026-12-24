/**
 * Màn hình của phân hệ API. Đường dẫn dùng tiền tố /tich-hop (KHÔNG dùng /api — /api/... là đường gọi máy chủ).
 */
import { Route } from 'react-router-dom';
import { lazyPage } from '@/lib/lazyPage';

const ThuApiPage = lazyPage(() => import('./thu-api/ThuApiPage'), 'ThuApiPage');
const HuongDanApiPage = lazyPage(() => import('./huong-dan/HuongDanApiPage'), 'HuongDanApiPage');
const NguonDuLieuPage = lazyPage(() => import('./nguon-du-lieu/NguonDuLieuPage'), 'NguonDuLieuPage');

export const apiRoutes = (
  <>
    <Route path="tich-hop/thu-api" element={<ThuApiPage />} />
    <Route path="tich-hop/huong-dan" element={<HuongDanApiPage />} />
    <Route path="tich-hop/nguon-du-lieu" element={<NguonDuLieuPage />} />
  </>
);
