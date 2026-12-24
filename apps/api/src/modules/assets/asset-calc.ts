/** Tính khấu hao, phân bổ, đánh giá lại (hàm thuần, không ghi dữ liệu). */
import { toCents } from '@ketoan/contracts';
import { toNumber } from '../../db/client.js';
import { Errors } from '../../core/errors.js';
import { effectiveAt, monthIndex, periodOf, type DepreciableAsset, type Period, type Revaluation } from './depreciation.js';

export function parsePeriod(s: string): Period {
  const m = /^(\d{4})-(\d{2})$/.exec(s);
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) throw Errors.validation('Kỳ dạng YYYY-MM');
  return { year: Number(m[1]), month: Number(m[2]) };
}

export const cents = (v: string | number | null | undefined) => toCents(toNumber(v ?? 0));
const centsOrNull = (v: string | number | null | undefined) => (v === null || v === undefined ? null : toCents(toNumber(v)));

export interface CalcRow {
  start_date: string; original_cost: string; depreciable_amount: string | null; useful_life_months: number; monthly_amount: string | null;
  opening_accumulated: string; opening_as_of: string | null; opening_remaining_months: number | null; status: string; disposed_date: string | null;
}

export const calcOf = (r: CalcRow, revaluations: Revaluation[] = []): DepreciableAsset => ({
  startDate: r.start_date,
  originalCost: cents(r.original_cost),
  depreciableAmount: centsOrNull(r.depreciable_amount),
  usefulLifeMonths: r.useful_life_months,
  monthlyAmount: centsOrNull(r.monthly_amount),
  openingAccumulated: cents(r.opening_accumulated),
  openingAsOf: r.opening_as_of,
  openingRemainingMonths: r.opening_remaining_months,
  status: r.status,
  disposedDate: r.disposed_date,
  revaluations,
});

export const revaluationOf = (e: { event_date: string; payload: Record<string, unknown> }): Revaluation => ({
  date: e.event_date,
  costDelta: cents(e.payload.costDelta as number),
  depreciableDelta: cents((e.payload.depreciableDelta ?? e.payload.costDelta) as number),
  accumulatedDelta: cents(e.payload.accumulatedDelta as number),
  monthlyAmount: centsOrNull(e.payload.monthlyAmount as number | null),
  remainingMonths: (e.payload.remainingMonths as number | null) ?? null,
});

/**
 * Các lần đánh giá lại của một tài sản, đã tính mức tháng khi chỉ khai số tháng còn lại:
 * mức = phần còn lại tại tháng đánh giá ÷ số tháng. `sumBefore(i)`: số đã trích (xu) trước tháng i.
 */
export function buildRevaluations(a: CalcRow, events: { kind: string; event_date: string | Date; payload: Record<string, unknown> }[], sumBefore: (i: number) => number): Revaluation[] {
  const revals: Revaluation[] = [];
  for (const e of events.filter((x) => x.kind === 'revaluation')) {
    const r = revaluationOf({ event_date: String(e.event_date), payload: e.payload });
    if (r.remainingMonths && r.monthlyAmount === null) {
      const before = calcOf(a, revals);
      const eff = effectiveAt({ ...before, revaluations: [...revals, { ...r, remainingMonths: null }] }, periodOf(r.date));
      const left = eff.depreciable - eff.opening - sumBefore(monthIndex(periodOf(r.date)));
      r.monthlyAmount = Math.max(Math.round(left / r.remainingMonths / 100) * 100, 0);
    }
    revals.push(r);
  }
  return revals;
}
