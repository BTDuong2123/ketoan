/**
 * Nhóm menu của phân hệ Thuế (thanh bên trái + trang chủ phân hệ). Mục có path mở màn; mục không path = chưa làm.
 * Mã chức năng (ACC.., DM..) và khoá mục giữ nguyên (màn đã ghim không mất). Muốn nhóm hiện thêm ở phân hệ khác: thêm khoá
 * nhóm vào manifest của phân hệ đó.
 */
import type { MenuItem } from '@ketoan/contracts';
import { sec } from '../../layout/menu-helpers';

export const taxMenu: MenuItem[] = [
  {
    key: 'tax',
    label: '5. Thuế',
    children: [
      sec('tax-operations', 'Nghiệp vụ'),
      { key: 'tax-info-completion', label: 'Bổ sung thông tin thuế', path: '/tax/info-completion', code: 'ACC78' },
      { key: 'tax-return', label: 'Tờ khai thuế GTGT', path: '/tax/vat-return', code: 'ACC66' },
      { key: 'cit-return', label: 'Quyết toán thuế TNDN', path: '/tax/cit-return', code: 'TNDN03' },
      { key: 'tax-authority-invoices', label: 'Hoá đơn từ cơ quan thuế', path: '/tax/tax-authority-invoices', code: 'THUE01' },
      { key: 'risky-invoices', label: 'Cảnh báo hoá đơn rủi ro', path: '/tax/risky-invoices', code: 'THUE02' },
      { key: 'taxpayer', label: 'Thông tin người nộp thuế', path: '/tax/taxpayer', code: 'TT01' },
      sec('tax-reports', 'Báo cáo'),
      { key: 'output-vat-listing', label: 'Báo cáo thuế ra', path: '/tax/output-vat-listing', code: 'ACC65' },
      { key: 'input-vat-listing', label: 'Báo cáo thuế vào', path: '/tax/input-vat-listing', code: 'ACC64' },
      { key: 'tax-summary', label: 'Bảng tổng hợp thuế GTGT', path: '/tax/summary', code: 'ACC91' },
    ],
  },
];
