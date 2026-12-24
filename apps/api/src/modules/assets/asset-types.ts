/** Kiểu dữ liệu, nhãn dùng chung của tài sản. */

export type AssetKind = 'fixed_asset' | 'tool' | 'prepaid';
export const KIND_LABEL: Record<AssetKind, string> = { fixed_asset: 'Tài sản cố định', tool: 'Công cụ dụng cụ', prepaid: 'Chi phí trả trước' };
export const EVENT_LABEL: Record<string, string> = { revaluation: 'Đánh giá lại', transfer: 'Điều chuyển', audit: 'Kiểm kê', increase: 'Hạch toán ghi tăng', decrease: 'Hạch toán ghi giảm / thanh lý' };
export const AUDIT_RESULT: Record<string, string> = { ok: 'Còn, đang dùng tốt', damaged: 'Hỏng, cần sửa chữa', unused: 'Không dùng đến', missing: 'Thiếu, không tìm thấy' };

export interface CategoryInput {
  code: string; name: string; kind: AssetKind; assetAccount?: string | null; depreciationAccount: string; expenseAccount: string; usefulLifeMonths?: number | null; parentCode?: string | null; isActive?: boolean;
}

export interface AllocationInput { percent: number; branchCode?: string | null; expenseAccount: string; costItemCode?: string | null; departmentCode?: string | null; contractCode?: string | null }

export interface AssetInput {
  code: string; name: string; kind: AssetKind; categoryCode?: string | null; branchCode: string; unit?: string; quantity?: number;
  acquiredDate?: string | null; startDate: string; originalCost: number; depreciableAmount?: number | null; usefulLifeMonths: number; monthlyAmount?: number | null;
  taxMonthlyAmount?: number | null; openingAccumulated?: number; openingAsOf?: string | null; openingRemainingMonths?: number | null;
  assetAccount?: string | null; depreciationAccount: string; expenseAccount: string;
  costItemCode?: string | null; departmentCode?: string | null; contractCode?: string | null; toolGroupCode?: string | null; usagePurposeCode?: string | null; specs?: { name: string; value: string }[]; allocations?: AllocationInput[];
  status?: 'in_use' | 'stopped' | 'disposed'; disposedDate?: string | null; note?: string;
}

export interface EventInput {
  kind: 'revaluation' | 'transfer' | 'audit';
  date: string;
  docNo?: string;
  note?: string;
  /** Đánh giá lại: chênh lệch (tăng +, giảm −) và thời gian còn lại. */
  costDelta?: number; depreciableDelta?: number | null; accumulatedDelta?: number; remainingMonths?: number | null; monthlyAmount?: number | null;
  /** Điều chuyển. */
  toBranchCode?: string;
  /** Kiểm kê. */
  result?: 'ok' | 'damaged' | 'unused' | 'missing'; actualQuantity?: number | null;
}
