/**
 * Nhóm menu của phân hệ Hệ thống (thanh bên trái + trang chủ phân hệ). Mục có path mở màn; mục không path = chưa làm.
 * Mã chức năng (ACC.., DM..) và khoá mục giữ nguyên (màn đã ghim không mất). Muốn nhóm hiện thêm ở phân hệ khác: thêm khoá
 * nhóm vào manifest của phân hệ đó.
 */
import type { MenuItem } from '@ketoan/contracts';

export const systemMenu: MenuItem[] = [
  {
    key: 'system',
    label: 'Hệ thống',
    children: [
      { key: 'work-branch', label: 'Chuyển chi nhánh làm việc', path: '/system/work-branch', code: 'HT04' },
      { key: 'organization', label: 'Thông tin đơn vị', path: '/configuration/organization', code: 'HT03' },
      { key: 'print-templates', label: 'Mẫu in', path: '/configuration/print-templates', code: 'HT05' },
      { key: 'users', label: 'Người dùng', path: '/configuration/users', code: 'HT01', permission: 'users:write' },
      { key: 'api-keys', label: 'Khoá API', path: '/configuration/api-keys', code: 'HT02', permission: 'users:write' },
    ],
  },
];
