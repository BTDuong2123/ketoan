/**
 * Màn hình của phân hệ Mua hàng. Đường dẫn là duy nhất trong cả phần mềm: menu phân hệ khác trỏ tới cũng mở đúng màn này.
 * Thêm màn: một dòng lazyPage + một <Route> ở đây, mục menu ở menu.ts cùng thư mục.
 */
import { Navigate, Route, useLocation } from 'react-router-dom';
import { lazyPage } from '@/lib/lazyPage';

const TongQuanMuaPage = lazyPage(() => import('./tong-quan/TongQuanMuaPage'), 'TongQuanMuaPage');
const ChungTuPage = lazyPage(() => import('./chung-tu/ChungTuPage'), 'ChungTuPage');
const SoKhoTheoMatHangPage = lazyPage(() => import('./bao-cao-kho/BaoCaoKhoPages'), 'SoKhoTheoMatHangPage');
const TonKhoTheoMatHangPage = lazyPage(() => import('./bao-cao-kho/BaoCaoKhoPages'), 'TonKhoTheoMatHangPage');
const ChinhSachPage = lazyPage(() => import('./chinh-sach/ChinhSachPage'), 'ChinhSachPage');
const ChiTietChinhSachPage = lazyPage(() => import('./chinh-sach/ChiTietChinhSachPage'), 'ChiTietChinhSachPage');
const HanMucPage = lazyPage(() => import('./han-muc/HanMucPage'), 'HanMucPage');
const ThuongPage = lazyPage(() => import('./thuong/ThuongPage'), 'ThuongPage');
const PhanBoPage = lazyPage(() => import('./phan-bo/PhanBoPage'), 'PhanBoPage');
const LoHanPage = lazyPage(() => import('./lo-han/LoHanPage'), 'LoHanPage');
const QuaTangPage = lazyPage(() => import('./qua-tang/QuaTangPage'), 'QuaTangPage');
const NhatKyMuaPage = lazyPage(() => import('./nhat-ky/NhatKyMuaPage'), 'NhatKyMuaPage');
const DoiChieuDonPage = lazyPage(() => import('./doi-chieu/DoiChieuDonPage'), 'DoiChieuDonPage');
const CaiDatMuaPage = lazyPage(() => import('./cai-dat/CaiDatMuaPage'), 'CaiDatMuaPage');
const NhaCungCapPage = lazyPage(() => import('./nha-cung-cap/NhaCungCapPage'), 'NhaCungCapPage');
const HoSoNccPage = lazyPage(() => import('./nha-cung-cap/HoSoNccPage'), 'HoSoNccPage');
const DatHangPage = lazyPage(() => import('./dat-hang/DatHangPage'), 'DatHangPage');
const CsdlPage = lazyPage(() => import('./csdl/CsdlPage'), 'CsdlPage');
const PhanCapPage = lazyPage(() => import('./ton-max/PhanCapPage'), 'PhanCapPage');
const KhoiDauPage = lazyPage(() => import('./khoi-dau/KhoiDauPage'), 'KhoiDauPage');
const TonMaxPage = lazyPage(() => import('./ton-max/TonMaxPage'), 'TonMaxPage');
const DangKyMaxPage = lazyPage(() => import('./ton-max/DangKyMaxPage'), 'DangKyMaxPage');
const CongThucPage = lazyPage(() => import('./ton-max/CongThucPage'), 'CongThucPage');
const ChuyenShopPage = lazyPage(() => import('./ton-max/ChuyenShopPage'), 'ChuyenShopPage');
const HoaDonNccPage = lazyPage(() => import('./hoa-don/HoaDonNccPage'), 'HoaDonNccPage');

export const muaHangRoutes = (
  <>
    <Route path="mua-hang/nha-cung-cap" element={<NhaCungCapPage />} />
    <Route path="mua-hang/nha-cung-cap/:code" element={<HoSoNccPage />} />
    <Route path="mua-hang/dat-hang" element={<DatHangPage />} />
    <Route path="mua-hang/ton-max" element={<TonMaxPage />} />
    <Route path="mua-hang/dang-ky-max" element={<DangKyMaxPage />} />
    <Route path="mua-hang/chuyen-shop" element={<ChuyenShopPage />} />
    <Route path="mua-hang/cong-thuc" element={<CongThucPage />} />
    <Route path="mua-hang/phan-cap" element={<PhanCapPage />} />
    <Route path="mua-hang/khoi-dau" element={<KhoiDauPage />} />
    <Route path="mua-hang/tong-quan" element={<TongQuanMuaPage />} />
    {/* MH03 Chứng từ mua hàng đã gộp vào MH11 Tổng hợp mua hàng — liên kết cũ (?mo, ?moi, ?loai…) chuyển sang, giữ tham số */}
    <Route path="mua-hang/chung-tu" element={<VeTongHop />} />
    <Route path="mua-hang/hoa-don-ncc" element={<HoaDonNccPage />} />
    <Route path="mua-hang/chinh-sach" element={<ChinhSachPage />} />
    <Route path="mua-hang/chi-tiet-chinh-sach" element={<ChiTietChinhSachPage />} />
    <Route path="mua-hang/han-muc" element={<HanMucPage />} />
    <Route path="mua-hang/thuong" element={<ThuongPage />} />
    <Route path="mua-hang/phan-bo" element={<PhanBoPage />} />
    <Route path="mua-hang/lo-han" element={<LoHanPage />} />
    <Route path="mua-hang/qua-tang" element={<QuaTangPage />} />
    <Route path="mua-hang/nhat-ky" element={<NhatKyMuaPage />} />
    <Route path="mua-hang/tong-hop" element={<ChungTuPage key="tong-hop" report="tong-hop" />} />
    <Route path="mua-hang/bao-cao" element={<ChungTuPage key="bao-cao" report="bao-cao" />} />
    <Route path="mua-hang/so-kho" element={<SoKhoTheoMatHangPage />} />
    <Route path="mua-hang/ton-kho" element={<TonKhoTheoMatHangPage />} />
    <Route path="mua-hang/doi-chieu" element={<DoiChieuDonPage />} />
    <Route path="mua-hang/cai-dat" element={<CaiDatMuaPage />} />
    <Route path="mua-hang/csdl" element={<CsdlPage />} />
    {/* Đường dẫn cũ (màn nhập nhanh dữ liệu giả, đã bỏ) → màn chứng từ mua hàng */}
    <Route path="mua-hang/phieu-mua" element={<Navigate to="/mua-hang/tong-hop" replace />} />
    <Route path="mua-hang/tra-ncc" element={<Navigate to="/mua-hang/tong-hop" replace />} />
  </>
);

function VeTongHop() {
  const { search } = useLocation();
  return <Navigate to={{ pathname: '/mua-hang/tong-hop', search }} replace />;
}
