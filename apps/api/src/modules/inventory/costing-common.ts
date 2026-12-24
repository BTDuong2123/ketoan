/** Kỳ, làm tròn, kiểu dữ liệu dùng chung khi tính giá vốn. */
import { Errors } from '../../core/errors.js';

export interface Period { year: number; month: number }
export const label = (p: Period) => `${p.year}-${String(p.month).padStart(2, '0')}`;
export const prevOf = (p: Period): Period => (p.month === 1 ? { year: p.year - 1, month: 12 } : { year: p.year, month: p.month - 1 });
export const cmp = (a: Period, b: Period) => a.year * 12 + a.month - (b.year * 12 + b.month);
export const firstDay = (p: Period) => `${label(p)}-01`;
export const lastDay = (p: Period) => new Date(Date.UTC(p.year, p.month, 0)).toISOString().slice(0, 10);

export function parsePeriod(s: string): Period {
  const m = /^(\d{4})-(\d{2})$/.exec(s);
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) throw Errors.validation('Kỳ dạng YYYY-MM');
  return { year: Number(m[1]), month: Number(m[2]) };
}

export const key = (group: string, sku: string) => `${group}|${sku}`;
export const round4 = (v: number) => Math.round(v * 10000) / 10000;

export interface CostingResult {
  period: string;
  monthsComputed: string[];
  items: number;
  /** status/docNo/total: phiếu GV tháng (phần còn lại); filled/filledTotal: số cặp dòng chờ giá vốn đã ghi đè, tổng tiền sau ghi đè. */
  branches: { branchCode: string; status: 'posted' | 'empty'; docNo?: string; total: number; filled: number; filledTotal: number }[];
  total: number;
  /** Tháng có dùng giá nhập từ Excel: số mã đã nhập; mã có xuất trong tháng mà không có trong tệp (đang tính bình quân). */
  imported: { count: number; missing: string[]; missingCount: number } | null;
}
