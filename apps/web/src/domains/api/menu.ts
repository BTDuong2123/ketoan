/**
 * Nhóm menu của phân hệ API (dành cho người viết / tích hợp API).
 */
import type { MenuItem } from '@ketoan/contracts';
import { sec } from '../../layout/menu-helpers';

export const apiMenu: MenuItem[] = [
  {
    key: 'integration',
    label: 'Tích hợp API',
    children: [
      sec('api-try', 'Thử & tài liệu'),
      { key: 'api-api-console', label: 'Thử API', path: '/integration/api-console', code: 'API01' },
      { key: 'api-guide', label: 'Hướng dẫn API', path: '/integration/guide', code: 'API02' },
      sec('api-cau-hinh', 'Cấu hình'),
      { key: 'api-data-source', label: 'Nguồn dữ liệu màn hình', path: '/integration/data-source', code: 'API03' },
      { key: 'api-api-keys', label: 'Khoá API', path: '/configuration/api-keys', code: 'HT02', permission: 'users:write' },
    ],
  },
];
