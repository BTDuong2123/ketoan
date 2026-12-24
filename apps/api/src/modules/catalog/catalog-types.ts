/** Kiểu dữ liệu, dấu xoá dùng chung của danh mục mặt hàng. */
import type { Db } from '../../db/client.js';

// ----------------------------------------------------------------------------------------------- kiểu dữ liệu

export interface UnitInput { unit: string; ratio: number; isDefault?: boolean; isPurchaseDefault?: boolean; weightKg?: number | null; note?: string }

export interface PriceInput { priceListCode: string; unit: string; price: number | null; isDefaultUnit?: boolean; note?: string }

export interface ProductInput {
  name?: string; unit?: string; note?: string;
  groupCode?: string | null; industryCode?: string | null; brandCode?: string | null; typeCode?: string | null;
  postingGroupCode?: string | null; taxOutCode?: string | null; taxInCode?: string | null; exciseRate?: number | null;
  isActive?: boolean;
  barcode?: string; imageUrl?: string; description?: string; weightKg?: number | null; origin?: string;
  isMain?: boolean; isUnder24m?: boolean; noSale?: boolean; exportAdjust?: boolean; isKct?: boolean; trackIdentifier?: boolean;
  /** Mã hàng cha (họ mã 1 cấp); null = không có. Tạo mới mà không gửi → tự gợi ý theo mã (mã 9 số + đuôi, trừ T). */
  parentSku?: string | null;
  units?: UnitInput[];
  prices?: PriceInput[];
}

export async function tombstone(trx: Db, tenantId: string, entity: 'product' | 'unit' | 'price' | 'price_list' | 'group', keys: string[]) {
  if (!keys.length) return;
  await trx.insertInto('catalog_tombstones').values(keys.map((key) => ({ tenant_id: tenantId, entity, key }))).execute();
}
