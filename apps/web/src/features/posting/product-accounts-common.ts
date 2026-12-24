/** Dùng chung của màn Mặt hàng – tài khoản. */

export interface ItemClass { code: string; name: string; parentCode: string | null; products: number }
export interface TaxCode { code: string; name: string; direction: string; isActive: boolean }
export type EditKey = 'note' | 'inventoryAccount' | 'cogsAccount' | 'revenueAccount' | 'discountAccount' | 'salesReturnAccount' | 'taxOutCode' | 'exciseRate' | 'taxInCode';

export const EDIT_COLS: { key: EditKey; header: string; width: number; kind: 'text' | 'account' | 'taxOut' | 'taxIn' | 'number' }[] = [
  { key: 'note', header: 'Ghi chú', width: 170, kind: 'text' },
  { key: 'inventoryAccount', header: 'TK kho', width: 85, kind: 'account' },
  { key: 'cogsAccount', header: 'TK giá vốn', width: 90, kind: 'account' },
  { key: 'revenueAccount', header: 'TK doanh thu', width: 100, kind: 'account' },
  { key: 'discountAccount', header: 'TK chiết khấu', width: 100, kind: 'account' },
  { key: 'salesReturnAccount', header: 'TK hàng bán trả lại', width: 130, kind: 'account' },
  { key: 'taxOutCode', header: 'Mã VAT ra', width: 90, kind: 'taxOut' },
  { key: 'exciseRate', header: 'Thuế TTĐB', width: 85, kind: 'number' },
  { key: 'taxInCode', header: 'Mã VAT vào', width: 95, kind: 'taxIn' },
];
