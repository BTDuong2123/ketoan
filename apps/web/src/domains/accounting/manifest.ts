import type { WebModule } from '../types';

export const accountingModule: WebModule = {
  key: 'accounting', label: 'Kế toán', icon: 'Calculator', color: '#1f66a3', order: 10,
  description: 'Chứng từ, định khoản, sổ sách, công nợ, báo cáo tài chính, khoá sổ',
  groups: ['overview', 'operations', 'general-reports', 'debts', 'cash', 'tax', 'fixed-asset-operations', 'financial-planning', 'catalogs', 'utilities'],
};
