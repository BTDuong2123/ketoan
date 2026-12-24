/** Kiểu dữ liệu, hàm số dùng chung của form mặt hàng. */

export interface SkuPreview { sku: string; prefix: string; segments: { level: number; code: string; name: string; skuCode: string; source?: 'declared' | 'inferred' | 'new' }[]; industryCode: string; brandCode: string }
