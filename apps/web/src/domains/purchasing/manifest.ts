import type { WebModule } from '../types';

export const purchasingModule: WebModule = {
  key: 'purchasing', label: 'Mua hàng', icon: 'Truck', color: '#e8710a', order: 30,
  description: 'Nhà cung cấp, mua hàng, trả hàng nhà cung cấp, công nợ phải trả',
  groups: ['purchasing-operations', 'purchasing-max-stock', 'purchasing-reports', 'purchasing-catalogs', 'purchasing-it'],
};
