/**
 * Nhóm menu của phân hệ Tài sản (thanh bên trái + trang chủ phân hệ). Mục có path mở màn; mục không path = chưa làm.
 * Mã chức năng (ACC.., DM..) và khoá mục giữ nguyên (màn đã ghim không mất). Muốn nhóm hiện thêm ở phân hệ khác: thêm khoá
 * nhóm vào manifest của phân hệ đó.
 */
import type { MenuItem } from '@ketoan/contracts';
import { soon, sec } from '../../layout/menu-helpers';

export const assetsMenu: MenuItem[] = [
  {
    key: 'fixed-asset-operations',
    label: '6. Tài sản cố định, CCDC',
    children: [
      sec('ts-ccdc', 'Công cụ dụng cụ, chi phí trả trước'),
      { key: 'ccdc', label: 'Công cụ dụng cụ', path: '/fixed-assets/tools', code: 'ACC22' },
      { key: 'cost-allocation', label: 'Phân bổ chi phí trả trước', path: '/fixed-assets/prepaid-expenses', code: 'ACC23' },
      { key: 'allocation-report', label: 'Báo cáo phân bổ chi phí', path: '/reports/expense-allocation', code: 'ACC27' },
      sec('asset-operations', 'Tài sản cố định'),
      { key: 'asset-acquisitions', label: 'Tăng tài sản cố định', path: '/fixed-assets/assets', code: 'ACC28' },
      { key: 'asset-disposals', label: 'Giảm tài sản cố định', path: '/fixed-assets/disposals', code: 'ACC30' },
      { key: 'depreciation', label: 'Tính khấu hao, phân bổ', path: '/fixed-assets/depreciation', code: 'ACC31' },
      { key: 'depreciation-plan', label: 'Kế hoạch khấu hao, phân bổ', path: '/fixed-assets/depreciation-plan', code: 'TS01' },
      { key: 'asset-revaluation', label: 'Đánh giá lại tài sản', path: '/fixed-assets/revaluation', code: 'ACC32' },
      { key: 'asset-transfers', label: 'Điều chuyển tài sản', path: '/fixed-assets/transfers', code: 'ACC33' },
      { key: 'asset-stocktakes', label: 'Kiểm kê tài sản', path: '/fixed-assets/stocktakes', code: 'ACC35' },
      soon('leased-assets', 'Chuyển TS thuê thành TS sở hữu', 'ACC34'),
      sec('asset-reports', 'Báo cáo'),
      { key: 'asset-register', label: 'Sổ tài sản', path: '/reports/asset-register', code: 'ACC29' },
      { key: 'bc-ts', label: 'Báo cáo tài sản', path: '/reports/assets', code: 'ACC42' },
      { key: 'asset-tracking', label: 'BC theo dõi TSCĐ và CCDC', path: '/reports/fixed-asset-tracking', code: 'ACC85' },
      { key: 'capital-sources', label: 'Sổ theo dõi chi tiết nguồn vốn CSH', path: '/reports/capital-sources', code: 'ACC86' },
    ],
  },
];
