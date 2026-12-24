import type { WebModule } from '../types';

export const assetsModule: WebModule = {
  key: 'assets', label: 'Tài sản', icon: 'Building2', color: '#00838f', order: 60, topBar: false,
  description: 'Tài sản cố định, khấu hao, công cụ dụng cụ',
  groups: ['fixed-asset-operations'],
};
