/**
 * Nhóm menu của phân hệ Bán hàng (thanh bên trái + trang chủ phân hệ). Mục có path mở màn; mục không path = chưa làm.
 * Mã chức năng (ACC.., DM..) và khoá mục giữ nguyên (màn đã ghim không mất). Muốn nhóm hiện thêm ở phân hệ khác: thêm khoá
 * nhóm vào manifest của phân hệ đó.
 */
import type { MenuItem } from '@ketoan/contracts';

export const salesMenu: MenuItem[] = [
  // ---------------- Phân hệ Bán hàng ----------------
  {
    key: 'sales-operations',
    label: 'Nghiệp vụ bán hàng',
    children: [
      { key: 'sales-documents', label: 'Phiếu bán hàng', path: '/sales/sale-documents', code: 'BH10' },
      { key: 'sales-returns', label: 'Hàng bán trả lại', path: '/sales/returns', code: 'BH11' },
    ],
  },
  {
    key: 'sales',
    label: 'Báo cáo bán hàng',
    children: [
      { key: 'sales-reports', label: 'Báo cáo bán hàng', path: '/sales/reports', code: 'BH01' },
      { key: 'sales-summary', label: 'Tổng hợp bán hàng', path: '/sales/summary', code: 'BH02' },
      { key: 'receipts', label: 'Thu tiền theo hình thức thanh toán', path: '/sales/receipts', code: 'BH03' },
      { key: 'sales-receipts', label: 'Báo cáo thu tiền bán hàng', path: '/sales/sales-receipts', code: 'BH05' },
      { key: 'gross-profit', label: 'Lãi gộp', path: '/sales/gross-profit', code: 'BH04' },
      { key: 'sales-adjustment-issues', label: 'Phiếu xuất điều chỉnh', path: '/sales/adjustment-issues', code: 'BH06' },
      { key: 'sales-journal', label: 'Sổ nhật ký bán hàng', path: '/debts/sales-journal', code: 'ACC84' },
      { key: 'sales-output-vat', label: 'Báo cáo thuế ra', path: '/tax/output-vat-listing', code: 'ACC65' },
    ],
  },
  {
    key: 'sales-catalogs',
    label: 'Danh mục bán hàng',
    children: [
      { key: 'sales-partners', label: 'Đối tượng', path: '/catalogs/partners', code: 'DM03' },
      { key: 'sales-customers', label: 'Khách hàng', path: '/catalogs/customers', code: 'DM12' },
      { key: 'sales-partner-groups', label: 'Nhóm đối tượng', path: '/catalogs/partner-groups', code: 'DM08' },
      { key: 'sales-payment-methods', label: 'Hình thức thanh toán', path: '/configuration/payment-methods', code: 'DM05' },
      { key: 'sales-products', label: 'Danh mục mặt hàng', path: '/catalogs/products', code: 'DM10' },
      { key: 'sales-units', label: 'Danh mục đơn vị tính', path: '/catalogs/units', code: 'DM15' },
      { key: 'sales-price-lists', label: 'Bảng giá bán', path: '/catalogs/price-lists', code: 'DM14' },
    ],
  },
];
