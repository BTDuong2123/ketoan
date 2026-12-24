import type { WebModule } from '../types';

export const salesModule: WebModule = {
  key: 'sales', label: 'Bán hàng', icon: 'ShoppingCart', color: '#d93025', order: 40,
  description: 'Khách hàng, bán hàng, hàng bán trả lại, công nợ phải thu',
  groups: ['sales-operations', 'sales', 'sales-catalogs'],
};
