/** Phân hệ QUỸ: thu chi tiền mặt, ngân hàng, đề nghị thanh toán. */
import type { ApiModule } from '../types.js';
import { LEDGER } from '../core.js';
import { voucherRoutes } from '../../modules/vouchers/voucher.routes.js';
import { paymentRequestRoutes } from './payment-requests/payment-request.routes.js';

export const cashModule: ApiModule = { key: 'cash', label: 'Quỹ', routes: [...LEDGER, voucherRoutes, paymentRequestRoutes] };
