import type { WebModule } from '../types';

export const systemModule: WebModule = {
  key: 'system', label: 'Hệ thống', icon: 'Settings', color: '#546e7a', order: 90,
  description: 'Đơn vị, người dùng & phân quyền, khoá API, kết nối, cài đặt',
  groups: ['system'],
};
