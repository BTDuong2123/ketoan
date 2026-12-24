/** Kiểu dữ liệu dùng chung của danh mục tài khoản. */

export interface Account {
  code: string; name: string; nameEn: string | null; parentCode: string | null; level: number; normalSide: string; isPosting: boolean;
  trackPartner: boolean; trackCostItem: boolean; trackDepartment: boolean; trackContract: boolean; trackEmployee: boolean; trackCase: boolean; trackProject: boolean; trackCapitalSource: boolean; trackCashflow: boolean;
  isForeignCurrency: boolean; trackProduct: boolean; trackInternalDebt: boolean; isVat: boolean; isDebt: boolean; isLoan: boolean; alwaysIncrease: boolean; isLedger: boolean; isCost: boolean;
  isActive: boolean;
}

export type Flag = { [K in keyof Account]: Account[K] extends boolean ? K : never }[keyof Account];
