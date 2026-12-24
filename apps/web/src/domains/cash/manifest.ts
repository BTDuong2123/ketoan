import type { WebModule } from '../types';

export const cashModule: WebModule = {
  key: 'cash', label: 'Quỹ', icon: 'Wallet', color: '#0f9d58', order: 20, topBar: false,
  description: 'Thu chi tiền mặt, ngân hàng, đề nghị thanh toán, sổ quỹ',
  groups: ['cash-operations', 'cash-reports'],
};
