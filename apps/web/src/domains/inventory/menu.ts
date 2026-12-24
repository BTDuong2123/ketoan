/**
 * Nhóm menu của phân hệ Kho (thanh bên trái + trang chủ phân hệ). Mục có path mở màn; mục không path = chưa làm.
 * Mã chức năng (ACC.., DM..) và khoá mục giữ nguyên (màn đã ghim không mất). Muốn nhóm hiện thêm ở phân hệ khác: thêm khoá
 * nhóm vào manifest của phân hệ đó.
 */
import type { MenuItem } from '@ketoan/contracts';

export const inventoryMenu: MenuItem[] = [
  // ---------------- Phân hệ Kho ----------------
  {
    key: 'inventory-operations',
    label: 'Nghiệp vụ kho',
    children: [
      { key: 'inventory-stock-transfers', label: 'Phiếu chuyển kho', path: '/inventory/stock-transfers', code: 'KHO01' },
      { key: 'inventory-costing', label: 'Tính giá vốn', path: '/operations/costing', code: 'ACC49' },
    ],
  },
  {
    key: 'inventory-reports',
    label: 'Báo cáo kho',
    children: [
      { key: 'inventory-stock-movement', label: 'BC nhập xuất tồn hàng hoá', path: '/reports/stock-movement', code: 'ACC83' },
      { key: 'inventory-item-ledger', label: 'Sổ chi tiết hàng hoá', path: '/reports/item-ledger', code: 'ACC82' },
      { key: 'inventory-stock-transfers', label: 'Bảng kê chuyển kho', path: '/reports/stock-transfers', code: 'HH01' },
    ],
  },
  {
    key: 'inventory-catalogs',
    label: 'Danh mục kho',
    children: [
      { key: 'inventory-products', label: 'Danh mục mặt hàng', path: '/catalogs/products', code: 'DM10' },
      { key: 'inventory-units', label: 'Danh mục đơn vị tính', path: '/catalogs/units', code: 'DM15' },
      { key: 'inventory-product-categories', label: 'Phân loại hàng hoá', path: '/catalogs/product-categories', code: 'DM11' },
      { key: 'inventory-item-classes', label: 'Mặt hàng - Tài khoản', path: '/configuration/item-classes', code: 'ACC17' },
      { key: 'inventory-branches', label: 'Chi nhánh (kho, cửa hàng)', path: '/catalogs/branches', code: 'DM02' },
      { key: 'inventory-warehouses', label: 'Danh mục kho', path: '/catalogs/warehouses', code: 'DM12' },
    ],
  },
];
