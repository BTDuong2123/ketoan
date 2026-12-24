import type { WebModule } from '../types';

export const thue: WebModule = {
  key: 'tax', label: 'Thuế', icon: 'Landmark', color: '#5d4037', order: 70, topBar: false,
  description: 'Hoá đơn, bảng kê, tờ khai thuế GTGT, TNDN',
  groups: ['tax'],
};
