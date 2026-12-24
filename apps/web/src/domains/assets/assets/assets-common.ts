/** Kiểu dữ liệu, truy vấn dùng chung của phân hệ Tài sản. */
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

export type AssetKind = 'fixed_asset' | 'tool' | 'prepaid';
export const KIND_LABEL: Record<AssetKind, string> = { fixed_asset: 'Tài sản cố định', tool: 'Công cụ dụng cụ', prepaid: 'Chi phí trả trước' };
export const STATUS_LABEL: Record<string, string> = { in_use: 'Đang dùng', stopped: 'Tạm ngừng trích', disposed: 'Đã ghi giảm' };
export const AUDIT_RESULT: Record<string, string> = { ok: 'Còn, đang dùng tốt', damaged: 'Hỏng, cần sửa chữa', unused: 'Không dùng đến', missing: 'Thiếu, không tìm thấy' };
export const thisMonth = () => new Date().toISOString().slice(0, 7);
export const today = () => new Date().toISOString().slice(0, 10);
export const parseMoney = (s: string) => (s.trim() === '' ? undefined : Number(s.replace(/[^\d-]/g, '')));
export interface Category { code: string; name: string; kind: AssetKind; kindLabel: string; assetAccount: string | null; depreciationAccount: string; expenseAccount: string; usefulLifeMonths: number | null; parentCode: string | null; isActive: boolean }
export interface Allocation { percent: number; branchCode: string | null; expenseAccount: string; costItemCode: string | null; departmentCode: string | null; contractCode: string | null }

export interface Asset {
  code: string; name: string; kind: AssetKind; kindLabel: string; categoryCode: string | null; categoryName: string | null; branchCode: string; branchName: string;
  unit: string; quantity: number; acquiredDate: string | null; startDate: string; originalCost: number; currentCost: number; depreciableAmount: number | null; usefulLifeMonths: number;
  monthlyAmount: number | null; openingAccumulated: number; openingAsOf: string | null; openingRemainingMonths: number | null;
  assetAccount: string | null; depreciationAccount: string; expenseAccount: string; costItemCode: string | null; departmentCode: string | null; contractCode: string | null;
  toolGroupCode?: string | null; usagePurposeCode?: string | null;
  specs?: { name: string; value: string }[]; hasPhoto?: boolean;
  allocations: Allocation[]; status: string; disposedDate: string | null; note: string; accumulated: number; remaining: number; lastPeriod: string | null;
}

export interface AssetEvent {
  id: string; kind: 'revaluation' | 'transfer' | 'audit' | 'increase' | 'decrease'; kindLabel: string; date: string; docNo: string; note: string; createdBy: string; assetCode: string; assetName: string; assetKind: string; branchCode: string;
  costDelta?: number; accumulatedDelta?: number; remainingMonths?: number | null; monthlyAmount?: number | null; fromBranchCode?: string; toBranchCode?: string; postings?: { branchCode: string; docNo: string }[]; result?: string; resultLabel?: string; actualQuantity?: number | null; bookQuantity?: number;
}

interface Dim { code: string; name: string; isActive: boolean }
export const useCategories = () => useQuery({ queryKey: ['asset-categories'], queryFn: () => api.get<Category[]>('/api/v1/asset-categories'), staleTime: 60_000 });
export const useDim = (kind: string) => useQuery({ queryKey: ['dimensions', kind], queryFn: () => api.get<Dim[]>(`/api/v1/dimensions/${kind}`), staleTime: 60_000 });
export const useAssets = (kind?: AssetKind) => useQuery({ queryKey: ['assets', kind ?? 'all'], queryFn: () => api.get<Asset[]>('/api/v1/assets', { kind }) });
