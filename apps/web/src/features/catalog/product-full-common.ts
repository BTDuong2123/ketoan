/** Dùng chung của form mặt hàng đầy đủ. */

export type ClassKind = 'brand' | 'industry' | 'group' | 'type';
export interface Unit { unit: string; ratio: number; isDefault: boolean; isPurchaseDefault?: boolean; weightKg: number | null; note: string }
interface Price { priceListCode: string; unit: string; price: number | null; isDefaultUnit: boolean; note: string }

export interface FullProduct {
  sku: string; name: string; unit: string; note: string;
  groupCode: string | null; industryCode: string | null; brandCode: string | null; typeCode: string | null;
  postingGroupCode: string | null; taxOutCode: string | null; taxInCode: string | null; exciseRate: number | null; isActive: boolean;
  barcode: string; imageUrl: string; description: string; weightKg: number | null; origin: string;
  isMain: boolean; isUnder24m: boolean; noSale: boolean; exportAdjust: boolean; isKct: boolean; trackIdentifier: boolean;
  /** Mã hàng cha (họ mã 1 cấp); null = không có. */
  parentSku?: string | null;
  units: Unit[]; prices: Price[];
}

export const parseNum = (s: string): number | null => {
  const t = s.replace(/\./g, '').replace(/\s/g, '').replace(',', '.');
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};
