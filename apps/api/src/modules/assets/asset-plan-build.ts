/** Lập kế hoạch khấu hao từng tháng (hàm thuần). */
import { sql } from 'kysely';
import { fromCents, toCents } from '@ketoan/contracts';
import { toNumber, type Db } from '../../db/client.js';
import { buildRevaluations, calcOf, type CalcRow } from './asset.service.js';
import { chargeFor, effectiveAt, firstChargePeriod, fromIndex, monthIndex, periodLabel } from './depreciation.js';

const cents = (v: string | number | null | undefined) => toCents(toNumber(v ?? 0));
export interface PlanMonth { period: string; amount: number; status: 'posted' | 'planned' | 'missing'; accumulated: number; remaining: number }
interface PlanAsset { code: string; name: string; kind: string; branchCode: string; depreciable: number; months: PlanMonth[] }

/** Lịch khấu hao của các tài sản (xu → đồng ở kết quả). Tháng trước tháng hiện tại chưa ghi sổ = "missing". */
export async function buildPlans(trx: Db, tenantId: string, filter: { code?: string; kind?: string }, today = new Date()): Promise<PlanAsset[]> {
  const assets = await sql<CalcRow & { id: string; code: string; name: string; kind: string; branch_code: string; tax_monthly_amount: string | null }>`
    SELECT a.id, a.code, a.name, a.kind, b.code AS branch_code, a.start_date::text, a.original_cost, a.depreciable_amount, a.useful_life_months, a.monthly_amount, a.tax_monthly_amount,
           a.opening_accumulated, a.opening_as_of::text, a.opening_remaining_months, a.status, a.disposed_date::text
      FROM assets a JOIN branches b ON b.id = a.branch_id
     WHERE a.tenant_id = ${tenantId}
       ${filter.code ? sql`AND a.code = ${filter.code}` : sql``}
       ${filter.kind ? sql`AND a.kind = ${filter.kind}` : sql``}
     ORDER BY a.kind, a.code`.execute(trx);
  const ids = assets.rows.map((a) => a.id);
  if (!ids.length) return [];
  const [posted, events, overrides] = await Promise.all([
    trx.selectFrom('asset_depreciations').select(['asset_id', 'year', 'month', 'amount', 'covers_from']).where('asset_id', 'in', ids).execute(),
    trx.selectFrom('asset_events').select(['asset_id', 'kind', 'event_date', 'payload']).where('asset_id', 'in', ids).where('kind', '=', 'revaluation').orderBy('event_date').orderBy('id').execute(),
    trx.selectFrom('asset_depreciation_overrides').select(['asset_id', 'year', 'month', 'amount']).where('asset_id', 'in', ids).execute(),
  ]);
  const nowIdx = today.getFullYear() * 12 + today.getMonth();
  return assets.rows.map((a) => {
    const done = new Map(posted.filter((r) => r.asset_id === a.id).map((r) => [r.year * 12 + r.month - 1, cents(r.amount)]));
    const ov = new Map(overrides.filter((r) => r.asset_id === a.id).map((r) => [r.year * 12 + r.month - 1, cents(r.amount)]));
    // Tháng đã được dòng "trích bổ sung" của một tháng sau bao gồm: không tính lại.
    const covered = new Set<number>();
    for (const r of posted.filter((x) => x.asset_id === a.id && x.covers_from !== null)) for (let i = r.covers_from!; i < r.year * 12 + r.month - 1; i++) covered.add(i);
    const sumBefore = (i: number) => [...done.entries()].filter(([k]) => k < i).reduce((s, [, v]) => s + v, 0);
    const calc = calcOf(a, buildRevaluations(a, events.filter((e) => e.asset_id === a.id), sumBefore));
    const taxMonthly: number | null = null;
    const first = monthIndex(firstChargePeriod(calc));
    const lastPosted = Math.max(-1, ...done.keys());
    // Tháng cuối theo thời gian sử dụng sau mọi lần đánh giá lại; cộng thêm vài tháng phòng phần lẻ dồn cuối.
    const end = Math.max(effectiveAt(calc, fromIndex(monthIndex({ year: 2200, month: 1 }))).lastIdx + 2, lastPosted);
    const months: PlanMonth[] = [];
    let acc = 0;
    for (let i = first; i <= end; i++) {
      let amount: number;
      let status: PlanMonth['status'];
      if (done.has(i)) { amount = done.get(i)!; status = 'posted'; }
      else if (covered.has(i)) continue;
      else { amount = ov.get(i) ?? chargeFor(calc, fromIndex(i), acc, taxMonthly); status = i < nowIdx ? 'missing' : 'planned'; }
      acc += amount;
      const eff = effectiveAt(calc, fromIndex(i));
      if (amount !== 0 || status === 'posted') months.push({ period: periodLabel(fromIndex(i)), amount: fromCents(amount), status, accumulated: fromCents(eff.opening + acc), remaining: fromCents(eff.depreciable - eff.opening - acc) });
    }
    const eff = effectiveAt(calc, fromIndex(end));
    return { code: a.code, name: a.name, kind: a.kind, branchCode: a.branch_code, depreciable: fromCents(eff.depreciable), months };
  });
}
