import type { WebModule } from '../types';

export const warehouse: WebModule = {
  key: 'inventory', label: 'Kho', icon: 'Warehouse', color: '#7b1fa2', order: 50,
  description: 'Nhập xuất, chuyển kho, tồn kho, giá vốn, mặt hàng & bảng giá',
  groups: ['inventory-operations', 'inventory-reports', 'inventory-catalogs'],
};
