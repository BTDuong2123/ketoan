/**
 * Lưu đồ QUY TRÌNH của từng phân hệ (thẻ "Quy trình" ở trang chủ phân hệ /app/<key>). Phân hệ chưa khai thì trang chủ chỉ
 * có danh sách chức năng. Thêm cho phân hệ khác: viết một component dùng components/process/QuyTrinh (khai FlowDef) rồi
 * đăng ký ở đây.
 */
import type { ComponentType } from 'react';
import { PurchaseProcessFlow } from './purchasing/process/PurchaseProcessFlow';

export const MODULE_FLOWS: Record<string, ComponentType> = {
  'purchasing': PurchaseProcessFlow,
};
