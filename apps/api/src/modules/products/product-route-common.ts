/** Dùng chung của các API mặt hàng. */
import { z } from 'zod';

export const tags = ['Danh mục: Mặt hàng'];
export const ITEM_CLASS_KINDS = ['brand', 'industry', 'group', 'type'] as const;
export type ClassKind = (typeof ITEM_CLASS_KINDS)[number];
export const COLUMN: Record<ClassKind, 'brand_code' | 'industry_code' | 'group_code' | 'type_code'> = { brand: 'brand_code', industry: 'industry_code', group: 'group_code', type: 'type_code' };
export const LABEL: Record<ClassKind, string> = { brand: 'Nhãn hàng', industry: 'Ngành hàng', group: 'Nhóm hàng', type: 'Loại hàng' };
export const code = z.string().trim().max(64);
export const ACC_FIELDS = ['inventoryAccount', 'cogsAccount', 'revenueAccount', 'discountAccount', 'salesReturnAccount'] as const;
export type AccField = (typeof ACC_FIELDS)[number];

export const GROUP_COL: Record<AccField, 'inventory_account' | 'cogs_account' | 'revenue_account' | 'discount_account' | 'sales_return_account'> = {
  inventoryAccount: 'inventory_account', cogsAccount: 'cogs_account', revenueAccount: 'revenue_account', discountAccount: 'discount_account', salesReturnAccount: 'sales_return_account',
};

export const ACC_LABEL: Record<AccField, string> = { inventoryAccount: 'TK kho', cogsAccount: 'TK giá vốn', revenueAccount: 'TK doanh thu', discountAccount: 'TK chiết khấu', salesReturnAccount: 'TK hàng bán trả lại' };

export const productAccountItem = z.object({
  sku: z.string().trim().min(1).max(64),
  note: z.string().max(500).optional(),
  exciseRate: z.coerce.number().min(0).max(100).nullish(),
  taxOutCode: code.nullish(),
  taxInCode: code.nullish(),
  inventoryAccount: code.optional(), cogsAccount: code.optional(), revenueAccount: code.optional(), discountAccount: code.nullish(), salesReturnAccount: code.optional(),
});
