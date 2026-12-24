/**
 * Màn hình của phân hệ Tài sản. Đường dẫn là duy nhất trong cả phần mềm: menu phân hệ khác trỏ tới cũng mở đúng màn này.
 * Thêm màn: một dòng lazyPage + một <Route> ở đây, mục menu ở menu.ts cùng thư mục.
 */
import { Route } from 'react-router-dom';
import { lazyPage } from '@/lib/lazyPage';

const AssetCategoriesPage = lazyPage(() => import('./assets/AssetPages'), 'AssetCategoriesPage');
const AssetEventsPage = lazyPage(() => import('./assets/AssetPages'), 'AssetEventsPage');
const AssetRegisterPage = lazyPage(() => import('./assets/AssetPages'), 'AssetRegisterPage');
const AssetsPage = lazyPage(() => import('./assets/AssetPages'), 'AssetsPage');
const DepreciationPage = lazyPage(() => import('./assets/AssetPages'), 'DepreciationPage');
const AssetPlanPage = lazyPage(() => import('./assets/AssetPosting'), 'AssetPlanPage');

export const assetsRoutes = (
  <>
    <Route path="fixed-assets/assets" element={<AssetsPage key="tscd" kind="fixed_asset" />} />
    <Route path="fixed-assets/disposals" element={<AssetsPage key="disposals" kind="fixed_asset" decrease />} />
    <Route path="fixed-assets/tools" element={<AssetsPage kind="tool" />} />
    <Route path="fixed-assets/prepaid-expenses" element={<AssetsPage kind="prepaid" />} />
    <Route path="fixed-assets/depreciation" element={<DepreciationPage />} />
    <Route path="fixed-assets/depreciation-plan" element={<AssetPlanPage />} />
    <Route path="fixed-assets/revaluation" element={<AssetEventsPage key="revaluation" kind="revaluation" />} />
    <Route path="fixed-assets/transfers" element={<AssetEventsPage key="transfer" kind="transfer" />} />
    <Route path="fixed-assets/stocktakes" element={<AssetEventsPage key="audit" kind="audit" />} />
    <Route path="catalogs/asset-categories" element={<AssetCategoriesPage />} />
    <Route path="reports/asset-register" element={<AssetRegisterPage key="acc29" preset={{ title: 'Sổ tài sản cố định', code: 'ACC29', subtitle: 'Nguyên giá, khấu hao luỹ kế đầu kỳ, trích trong kỳ, giá trị còn lại của từng tài sản', kind: 'fixed_asset' }} />} />
    <Route path="reports/expense-allocation" element={<AssetRegisterPage key="acc27" preset={{ title: 'Báo cáo phân bổ chi phí', code: 'ACC27', subtitle: 'Công cụ dụng cụ, chi phí trả trước: đã phân bổ, phân bổ trong kỳ, còn lại', kind: 'tool' }} />} />
    <Route path="reports/assets" element={<AssetRegisterPage key="acc42" preset={{ title: 'Báo cáo tài sản', code: 'ACC42', subtitle: 'Toàn bộ tài sản cố định, công cụ dụng cụ, chi phí trả trước trong kỳ' }} />} />
    <Route path="reports/fixed-asset-tracking" element={<AssetRegisterPage key="acc85" preset={{ title: 'BC theo dõi TSCĐ và CCDC', code: 'ACC85', subtitle: 'Tăng, giảm, khấu hao, phân bổ của tài sản cố định và công cụ dụng cụ theo chi nhánh' }} />} />
  </>
);
