/** Hạn mức, nợ đến hạn nhà cung cấp. */
import { sql } from 'kysely';
import { AGING_BUCKETS, agingBucket, brandShare, creditStatus, daysBetween, scheduleStatus } from '@ketoan/contracts/purchasing';
import { toNumber, type Db } from '../../db/client.js';
import { apBalance, openOfBrand, pendingOf, type Ctx } from './analysis.js';
import { noDueDate, type StoredDoc } from './store.js';
import { today } from './report-common.js';

/** Hạn mức nhãn đang bị chiếm ở một chi nhánh: nợ nhãn đã ghi (số dư đầu + phiếu đã duyệt còn mở) và phiếu đang chờ. */
export async function brandBranchUsage(trx: Db, tenantId: string, ctx: Ctx, brand: string, branch: string, asOf = today()) {
  const docs = ctx.docs.filter((d) => d.branchCode === branch && d.status === 'approved' && ['receipt', 'return', 'exchange', 'cost'].includes(d.kind));
  const current = (ctx.settings.brandOpening[brand]?.[branch] ?? 0) + (await openOfBrand(trx, tenantId, docs, brand));
  return { current, pending: pendingOf(ctx.docs, (d) => d.branchCode === branch, asOf, undefined, (d) => brandShare(d, brand)) };
}

export async function creditOverview(trx: Db, tenantId: string, ctx: Ctx, asOf = today()) {
  const limits = ctx.policies.filter((p) => p.kind === 'credit_limit' && p.isActive);
  const partners = [];
  for (const p of limits.filter((x) => x.scope.partnerCode && !x.scope.brandCode)) {
    const code = p.scope.partnerCode!;
    const s = creditStatus(p, await apBalance(trx, tenantId, code, asOf), pendingOf(ctx.docs, (d) => d.partnerCode === code, asOf), 0)!;
    partners.push({ policy: p.code, partnerCode: code, ...s });
  }
  const brands = [];
  for (const p of limits.filter((x) => x.scope.brandCode && !x.scope.partnerCode)) {
    const brand = p.scope.brandCode!;
    const rule = p.rule as { limit: number; branches?: Record<string, number> };
    const rows = [];
    for (const [branch, lim] of Object.entries(rule.branches ?? {})) {
      const u = await brandBranchUsage(trx, tenantId, ctx, brand, branch, asOf);
      rows.push({ branchCode: branch, ...creditStatus({ ...p, rule: { ...rule, limit: lim, branches: {} } }, u.current, u.pending, 0)! });
    }
    const allocated = Object.values(rule.branches ?? {}).reduce((a, b) => a + b, 0);
    brands.push({ policy: p.code, id: p.id, brandCode: brand, limit: rule.limit, allocated, unallocated: rule.limit - allocated, branches: rows });
  }
  const supply = ctx.policies.filter((p) => p.kind === 'supply_target' && p.isActive).map((p) => {
    const period = String(p.rule.period);
    return {
      // Chỉ tiêu theo NCC (phạm vi có NCC): chỉ cộng phiếu nhập của NCC đó.
      policy: p.code, name: p.name, brandCode: p.scope.brandCode, partnerCode: p.scope.partnerCode, period,
      branches: Object.entries((p.rule.branches as Record<string, number>) ?? {}).map(([branch, target]) => {
        const done = Math.round(ctx.docs.filter((d) => d.kind === 'receipt' && d.status === 'approved' && d.branchCode === branch && d.docDate.startsWith(period) && (!p.scope.partnerCode || d.partnerCode === p.scope.partnerCode)).reduce((s, d) => s + d.totals.beforeTax * (p.scope.brandCode ? brandShare(d, p.scope.brandCode) : 1), 0));
        return { branchCode: branch, target, done, pct: target ? Math.round((done / target) * 1000) / 10 : 0 };
      }),
    };
  });
  return { asOf, partners, brands, supply };
}

export interface DueRow { debtItemId: string; partnerCode: string; partnerName: string; branchCode: string; docNo: string; purchaseDocId?: string; docDate: string; seq?: number; dueDate: string; amount: number; paid: number; remaining: number; bucket: number; daysOverdue: number; daysToDue: number }

export async function dueList(trx: Db, tenantId: string, ctx: Ctx, f: { partnerCode?: string; asOf?: string } = {}) {
  const asOf = f.asOf ?? today();
  let q = trx.selectFrom('debt_items as i').innerJoin('partners as p', 'p.id', 'i.partner_id').innerJoin('branches as b', 'b.id', 'i.branch_id').leftJoin('accounting_events as e', 'e.id', 'i.event_id')
    .select(['i.id', 'i.event_id', 'i.doc_no', 'i.doc_date', 'i.due_date', 'i.amount', 'i.settled_amount', 'i.account_code', 'p.code as partner_code', 'p.name as partner_name', 'b.code as branch_code', 'e.doc_type', sql<string | null>`e.payload->>'dueDate'`.as('explicit_due')])
    .where('i.tenant_id', '=', tenantId).where('i.side', '=', 'credit').where('i.account_code', 'like', '331%').where(sql<boolean>`i.amount > i.settled_amount`);
  if (f.partnerCode) q = q.where('p.code', '=', f.partnerCode);
  const items = await q.orderBy('i.due_date').execute();
  const byEvent = new Map<string, StoredDoc>();
  for (const d of ctx.docs) for (const l of d.links) byEvent.set(l.eventId, d);
  const rows: DueRow[] = [];
  for (const i of items) {
    const amount = toNumber(i.amount), paid = toNumber(i.settled_amount);
    const doc = byEvent.get(String(i.event_id));
    const base = { debtItemId: String(i.id), partnerCode: i.partner_code, partnerName: i.partner_name, branchCode: i.branch_code, docNo: i.doc_no, purchaseDocId: doc?.id, docDate: String(i.doc_date).slice(0, 10) };
    // Số dư đầu kỳ không khai hạn: như công nợ cố định (cùng cách tính với cảnh báo nợ quá hạn trên phiếu — openDueOf).
    const openingNoDue = !doc && i.doc_type === 'opening' && !/^\d{4}-\d{2}-\d{2}$/.test(i.explicit_due ?? '');
    if (openingNoDue || (doc?.kind === 'receipt' && noDueDate(doc))) {
      // Công nợ cố định / số dư đầu kỳ không hạn: không tính hạn — xếp "Chưa đến hạn", không có ngày hạn.
      rows.push({ ...base, dueDate: '', amount, paid, remaining: amount - paid, bucket: 0, daysOverdue: 0, daysToDue: 0 });
    } else if (doc?.schedule?.length && doc.kind === 'receipt') {
      for (const s of scheduleStatus(doc.schedule, paid, asOf)) {
        if (s.remaining <= 0) continue;
        rows.push({ ...base, seq: s.seq, dueDate: s.dueDate, amount: s.amount, paid: s.paid, remaining: s.remaining, bucket: agingBucket(s.dueDate, asOf), daysOverdue: s.daysOverdue, daysToDue: daysBetween(asOf, s.dueDate) });
      }
    } else {
      const due = String(i.due_date).slice(0, 10);
      rows.push({ ...base, dueDate: due, amount, paid, remaining: amount - paid, bucket: agingBucket(due, asOf), daysOverdue: Math.max(0, daysBetween(due, asOf)), daysToDue: daysBetween(asOf, due) });
    }
  }
  const buckets = AGING_BUCKETS.map((label, i) => ({ label, amount: rows.filter((r) => r.bucket === i).reduce((s, r) => s + r.remaining, 0), count: rows.filter((r) => r.bucket === i).length }));
  return { asOf, rows, buckets };
}
