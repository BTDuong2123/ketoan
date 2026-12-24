/** Phân hệ BÁN HÀNG: khách hàng, bán hàng, hàng bán trả lại, công nợ phải thu, báo cáo bán hàng. */
import type { ApiModule } from '../types.js';
import { LEDGER } from '../core.js';
import { salesReportRoutes } from '../../modules/sales/sales-report.routes.js';

export const salesModule: ApiModule = { key: 'sales', label: 'Bán hàng', routes: [...LEDGER, salesReportRoutes] };
