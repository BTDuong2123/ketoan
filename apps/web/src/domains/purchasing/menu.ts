/**
 * Nhóm menu của phân hệ Mua hàng (thanh bên trái + trang chủ phân hệ). Mục có path mở màn; mục không path = chưa làm.
 * Mã chức năng (ACC.., DM..) và khoá mục giữ nguyên (màn đã ghim không mất). Muốn nhóm hiện thêm ở phân hệ khác: thêm khoá
 * nhóm vào manifest của phân hệ đó.
 */
import type { MenuItem } from '@ketoan/contracts';

export const purchasingMenu: MenuItem[] = [
  // ---------------- Phân hệ Mua hàng ----------------
  {
    key: 'purchasing-operations',
    label: 'Nghiệp vụ mua hàng',
    children: [
      { key: 'mh-ncc', label: 'Nhà cung cấp mua hàng', path: '/purchasing/suppliers', code: 'MH01' },
      { key: 'purchasing-summary', label: 'Tổng hợp mua hàng', path: '/purchasing/summary', code: 'MH11' },
      { key: 'purchasing-supplier-invoices', label: 'Hoá đơn đầu vào của NCC', path: '/purchasing/supplier-invoices', code: 'MH22' },
      { key: 'purchasing-credit-limits', label: 'Hạn mức & công nợ đến hạn', path: '/purchasing/credit-limits', code: 'MH05' },
      { key: 'purchasing-rebates', label: 'Tính thưởng cuối kỳ', path: '/purchasing/rebates', code: 'MH06' },
      { key: 'purchasing-cost-allocation', label: 'Phân bổ & giá vốn thực tế', path: '/purchasing/cost-allocation', code: 'MH07' },
      { key: 'purchasing-lot-expiry', label: 'Lô & hạn dùng', path: '/purchasing/lot-expiry', code: 'MH08' },
      { key: 'purchasing-gifts', label: 'Quà tặng', path: '/purchasing/gifts', code: 'MH09' },
      { key: 'purchasing-logs', label: 'Nhật ký mua hàng', path: '/purchasing/logs', code: 'MH10' },
    ],
  },
  {
    key: 'purchasing-max-stock',
    label: 'Tồn max & đặt hàng',
    children: [
      { key: 'purchasing-order-planning', label: 'Phân tích đặt hàng', path: '/purchasing/order-planning', code: 'MH02' },
      { key: 'purchasing-max-stock-board', label: 'Tồn max', path: '/purchasing/max-stock', code: 'MH16' },
      { key: 'purchasing-max-requests', label: 'Phiếu đăng ký tồn max', path: '/purchasing/max-requests', code: 'MH17' },
      { key: 'purchasing-shop-transfers', label: 'Chuyển hàng xuống shop', path: '/purchasing/shop-transfers', code: 'MH19' },
      { key: 'purchasing-order-formula', label: 'Công thức đặt hàng', path: '/purchasing/order-formula', code: 'MH18' },
    ],
  },
  {
    key: 'purchasing-catalogs',
    label: 'Danh mục mua hàng',
    children: [
      { key: 'purchasing-policies', label: 'Chính sách mua hàng', path: '/purchasing/policies', code: 'MH04' },
      { key: 'purchasing-settings', label: 'Cài đặt mua hàng', path: '/purchasing/settings', code: 'MH12' },
      { key: 'purchasing-partner-groups', label: 'Nhóm nhà cung cấp', path: '/catalogs/partner-groups', code: 'DM08' },
      { key: 'purchasing-products', label: 'Danh mục mặt hàng', path: '/catalogs/products', code: 'DM10' },
      { key: 'purchasing-product-categories', label: 'Nhóm hàng (ngành → nhãn → nhóm)', path: '/catalogs/product-categories', code: 'DM11' },
      { key: 'purchasing-units', label: 'Danh mục đơn vị tính', path: '/catalogs/units', code: 'DM15' },
      { key: 'purchasing-branch-hierarchy', label: 'Phân cấp chi nhánh – shop', path: '/purchasing/branch-hierarchy', code: 'MH15' },
      { key: 'purchasing-branches', label: 'Chi nhánh', path: '/catalogs/branches', code: 'DM02' },
      { key: 'purchasing-warehouses', label: 'Danh mục kho', path: '/catalogs/warehouses', code: 'DM12' },
    ],
  },
  {
    key: 'purchasing-reports',
    label: 'Báo cáo mua hàng',
    children: [
      { key: 'purchasing-report-list', label: 'Báo cáo mua hàng', path: '/purchasing/reports', code: 'MH23' },
      { key: 'purchasing-stock-ledger', label: 'Sổ kho theo mặt hàng', path: '/purchasing/stock-ledger', code: 'MH24' },
      { key: 'purchasing-stock-on-hand', label: 'Tồn kho theo mặt hàng', path: '/purchasing/stock-on-hand', code: 'MH25' },
      { key: 'purchasing-reconcile', label: 'Đối chiếu đơn đặt ↔ phiếu nhập', path: '/purchasing/reconcile', code: 'MH21' },
      { key: 'purchasing-policy-detail', label: 'Chi tiết chính sách mua hàng', path: '/purchasing/policy-detail', code: 'MH14' },
      { key: 'purchasing-journal', label: 'Sổ nhật ký mua hàng', path: '/reports/purchase-journal', code: 'ACC77' },
      { key: 'purchasing-entry-ledger', label: 'Sổ chi tiết định khoản theo mã hàng', path: '/reports/general-journal?docType=purchase&account=156', code: 'ACC89' },
      { key: 'purchasing-input-vat', label: 'Báo cáo thuế vào', path: '/tax/input-vat-listing', code: 'ACC64' },
      { key: 'purchasing-debts', label: 'Sổ tổng hợp công nợ phát sinh', path: '/reports/debts', code: 'ACC38' },
      { key: 'purchasing-stock-movement', label: 'BC nhập xuất tồn hàng hoá', path: '/reports/stock-movement', code: 'ACC83' },
    ],
  },
  {
    // Màn dành cho IT (nạp / dọn dữ liệu, cấu trúc bảng, 25 tình huống mẫu) — tách riêng để kế toán vào đỡ rối.
    key: 'purchasing-it',
    label: 'Nghiệp vụ IT (riêng)',
    children: [
      { key: 'purchasing-overview', label: 'Tổng quan & dữ liệu mẫu', path: '/purchasing/overview', code: 'MH00' },
      { key: 'purchasing-initial-data', label: 'Nhập dữ liệu khởi đầu', path: '/purchasing/initial-data', code: 'MH20' },
      { key: 'purchasing-database', label: 'Cơ sở dữ liệu mua hàng', path: '/purchasing/database', code: 'MH13' },
    ],
  },
];
