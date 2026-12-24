/** Phân hệ MUA HÀNG: nhà cung cấp, mua hàng, trả hàng nhà cung cấp, công nợ phải trả (chứng từ mua đi qua lõi chứng từ). */
import type { ApiModule } from '../types.js';
import { LEDGER } from '../core.js';
import { inventoryRoutes } from '../../modules/inventory/inventory.routes.js';
import { goodsReportRoutes } from '../../modules/reports/goods-reports.js';
import { purchaseRoutes } from './routes.js';
import { stockRoutes } from './max-stock-routes.js';
import { invoiceRoutes } from './invoice-routes.js';

export const purchasingModule: ApiModule = { key: 'purchasing', label: 'Mua hàng', routes: [...LEDGER, inventoryRoutes, goodsReportRoutes, purchaseRoutes, stockRoutes, invoiceRoutes] };
