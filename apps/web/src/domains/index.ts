/**
 * Danh sách phân hệ phía giao diện (trang Tổng quan, thanh phân hệ, menu trái). Thêm phân hệ: tạo một tệp manifest
 * cùng thư mục rồi thêm vào WEB_MODULES. Biến VITE_MODULES (vd "purchasing,inventory") thu gọn danh sách khi chạy dev một phân hệ.
 */
import type { WebModule } from './types';
import { accountingModule } from './accounting/manifest';
import { cashModule } from './cash/manifest';
import { purchasingModule } from './purchasing/manifest';
import { salesModule } from './sales/manifest';
import { warehouse } from './inventory/manifest';
import { assetsModule } from './assets/manifest';
import { thue } from './tax/manifest';
import { systemModule } from './system/manifest';
import { apiModule } from './api/manifest';
import { catalogModule } from './catalog/manifest';

export type { WebModule } from './types';

const ALL: WebModule[] = [accountingModule, cashModule, purchasingModule, salesModule, warehouse, catalogModule, assetsModule, thue, apiModule, systemModule];
// vite.config.ts (chạy trong Node, xuất erp-menu.json) cũng nạp tệp này: ở đó không có import.meta.env.
const only = String((import.meta as { env?: Record<string, string> }).env?.VITE_MODULES ?? '').split(',').map((s) => s.trim()).filter(Boolean);

export const WEB_MODULES: WebModule[] = (only.length ? ALL.filter((m) => only.includes(m.key) || m.key === 'system') : ALL)
  .slice().sort((a, b) => a.order - b.order);
