/** Chạy khấu hao, phân bổ một kỳ và ghi sổ theo chi nhánh; sổ tài sản. */
import { fromCents, toCents } from '@ketoan/contracts';
import { sql } from 'kysely';
import { db, toNumber, type Db } from '../../db/client.js';
import { Errors } from '../../core/errors.js';
import { writeAudit } from '../../core/audit.js';
import type { AuthContext } from '../../core/auth.js';
import { accountRepository } from '../accounts/account.repository.js';
import { documentRepository } from '../documents/document.repository.js';
import { logPosting } from '../documents/document.service.js';
import { ledgerRepository } from '../ledger/ledger.repository.js';
import { ledgerService } from '../ledger/ledger.service.js';
import type { DraftLine } from '../ledger/ledger.types.js';
import { addDays, chargeFor, firstChargePeriod, firstDayOf, fromIndex, lastDayOf, monthIndex, periodLabel, periodOf, scheduleAfter, splitByDays, splitByPercent, type Period } from './depreciation.js';
import { parsePeriod, cents, type CalcRow, calcOf, buildRevaluations } from './asset-calc.js';
import { type AssetKind, KIND_LABEL } from './asset-types.js';

/** Khấu hao, phân bổ theo kỳ và sổ tài sản. */
export const assetRuns = {
  /** Sửa tay số trích một tháng (amount null = bỏ số sửa tay, dùng lại số máy tính). Tính lại tháng để áp dụng. */
  async setOverride(auth: AuthContext, code: string, q: { period: string; amount: number | null; reason?: string }) {
    const p = parsePeriod(q.period);
    return db.transaction().execute(async (trx) => {
      const a = await trx.selectFrom('assets').select('id').where('tenant_id', '=', auth.tenantId).where('code', '=', code).executeTakeFirst();
      if (!a) throw Errors.notFound(`tài sản ${code}`);
      await trx.deleteFrom('asset_depreciation_overrides').where('asset_id', '=', a.id).where('year', '=', p.year).where('month', '=', p.month).execute();
      if (q.amount !== null) {
        if (!q.reason?.trim()) throw Errors.validation('Sửa tay số trích phải ghi lý do');
        await trx.insertInto('asset_depreciation_overrides').values({ asset_id: a.id, year: p.year, month: p.month, amount: q.amount, reason: q.reason.trim(), updated_by: auth.actor }).execute();
      }
      await writeAudit(trx, { tenantId: auth.tenantId, actor: auth.actor, action: 'asset.override', objectType: 'asset', objectId: code, after: q });
      return { code, period: q.period, amount: q.amount };
    });
  },

  /* ---------------- Tính khấu hao, phân bổ ---------------- */
  async run(auth: AuthContext, q: { period: string; catchUp?: boolean }) {
    const p = parsePeriod(q.period);
    const result = await db.transaction().execute((trx) => runPeriod(trx, auth, p, Boolean(q.catchUp)));
    return { period: periodLabel(p), ...result };
  },

  /** Sổ tài sản / bảng tính khấu hao, phân bổ trong khoảng ngày (theo tháng). */
  async register(auth: AuthContext, q: { from: string; to: string; kind?: AssetKind; branchCodes?: string[] }) {
    const fromIdx = q.from.slice(0, 7);
    const toIdx = q.to.slice(0, 7);
    const res = await sql<{
      code: string; name: string; kind: string; category_name: string | null; branch_code: string; unit: string; quantity: string; start_date: string; useful_life_months: number;
      original_cost: string; opening_accumulated: string; asset_account: string | null; depreciation_account: string; expense_account: string; status: string; disposed_date: string | null; acquired_date: string | null;
      before: string; within: string; overrides: string; cost_adj_before: string; cost_adj_within: string; acc_adj_before: string; acc_adj_within: string;
    }>`
      SELECT a.code, a.name, a.kind, c.name AS category_name, b.code AS branch_code, a.unit, a.quantity, a.start_date::text, a.useful_life_months,
             a.original_cost, a.opening_accumulated, a.asset_account, a.depreciation_account, a.expense_account, a.status, a.disposed_date::text, a.acquired_date::text,
             COALESCE((SELECT SUM(d.amount) FROM asset_depreciations d WHERE d.asset_id = a.id AND to_char(make_date(d.year, d.month, 1), 'YYYY-MM') < ${fromIdx}), 0) AS before,
             COALESCE((SELECT SUM(d.amount) FROM asset_depreciations d WHERE d.asset_id = a.id AND to_char(make_date(d.year, d.month, 1), 'YYYY-MM') BETWEEN ${fromIdx} AND ${toIdx}), 0) AS within,
             (SELECT COUNT(*) FROM asset_depreciation_overrides o WHERE o.asset_id = a.id AND to_char(make_date(o.year, o.month, 1), 'YYYY-MM') BETWEEN ${fromIdx} AND ${toIdx}) AS overrides,
             COALESCE((SELECT SUM((e.payload->>'costDelta')::numeric) FROM asset_events e WHERE e.asset_id = a.id AND e.kind = 'revaluation' AND e.event_date < ${q.from}::date), 0) AS cost_adj_before,
             COALESCE((SELECT SUM((e.payload->>'costDelta')::numeric) FROM asset_events e WHERE e.asset_id = a.id AND e.kind = 'revaluation' AND e.event_date BETWEEN ${q.from}::date AND ${q.to}::date), 0) AS cost_adj_within,
             COALESCE((SELECT SUM((e.payload->>'accumulatedDelta')::numeric) FROM asset_events e WHERE e.asset_id = a.id AND e.kind = 'revaluation' AND e.event_date < ${q.from}::date), 0) AS acc_adj_before,
             COALESCE((SELECT SUM((e.payload->>'accumulatedDelta')::numeric) FROM asset_events e WHERE e.asset_id = a.id AND e.kind = 'revaluation' AND e.event_date BETWEEN ${q.from}::date AND ${q.to}::date), 0) AS acc_adj_within
        FROM assets a
        JOIN branches b ON b.id = a.branch_id
        LEFT JOIN asset_categories c ON c.id = a.category_id
       WHERE a.tenant_id = ${auth.tenantId}
         AND a.start_date <= ${q.to}::date
         ${q.kind ? sql`AND a.kind = ${q.kind}` : sql``}
         ${q.branchCodes?.length ? sql`AND b.code = ANY(${q.branchCodes})` : sql``}
       ORDER BY a.kind, a.code`.execute(db);
    const t = { originalCost: 0, opening: 0, charge: 0, adjust: 0, closing: 0, remaining: 0 };
    const rows = res.rows
      .filter((r) => !(r.disposed_date && r.disposed_date < q.from && toNumber(r.within) === 0))
      .map((r) => {
        const cost = cents(r.original_cost) + cents(r.cost_adj_before) + cents(r.cost_adj_within);
        const opening = cents(r.opening_accumulated) + cents(r.before) + cents(r.acc_adj_before);
        const charge = cents(r.within);
        const adjust = cents(r.acc_adj_within);
        const closing = opening + charge + adjust;
        t.originalCost += cost; t.opening += opening; t.charge += charge; t.adjust += adjust; t.closing += closing; t.remaining += cost - closing;
        return {
          code: r.code, name: r.name, kind: r.kind, kindLabel: KIND_LABEL[r.kind as AssetKind], categoryName: r.category_name ?? '', branchCode: r.branch_code,
          unit: r.unit, quantity: toNumber(r.quantity), acquiredDate: r.acquired_date, startDate: r.start_date, usefulLifeMonths: r.useful_life_months,
          assetAccount: r.asset_account ?? '', depreciationAccount: r.depreciation_account, expenseAccount: r.expense_account,
          status: r.status, disposedDate: r.disposed_date, overridden: Number(r.overrides) > 0,
          increased: r.start_date >= q.from,
          decreased: Boolean(r.disposed_date && r.disposed_date >= q.from && r.disposed_date <= q.to),
          originalCost: fromCents(cost), costAdjust: fromCents(cents(r.cost_adj_within)), opening: fromCents(opening), charge: fromCents(charge), adjust: fromCents(adjust), closing: fromCents(closing), remaining: fromCents(cost - closing),
        };
      });
    return { rows, totals: { originalCost: fromCents(t.originalCost), opening: fromCents(t.opening), charge: fromCents(t.charge), adjust: fromCents(t.adjust), closing: fromCents(t.closing), remaining: fromCents(t.remaining) } };
  },

  /**
   * Phần chờ phân bổ còn lại của các thẻ công cụ / chi phí trả trước tại hết ngày `asOf`,
   * tách phần sẽ phân bổ trong 12 tháng tới (ngắn hạn) và phần sau đó (dài hạn), theo tài khoản 242x.
   */
  async prepaidSplit(trx: Db, tenantId: string, asOf: string) {
    const res = await sql<CalcRow & { depreciation_account: string; posted: string }>`
      SELECT a.depreciation_account, a.start_date::text, a.original_cost, a.depreciable_amount, a.useful_life_months, a.monthly_amount, a.opening_accumulated,
             a.opening_as_of::text, a.opening_remaining_months, a.status, a.disposed_date::text,
             COALESCE(SUM(d.amount) FILTER (WHERE make_date(d.year, d.month, 1) <= ${asOf}::date), 0) AS posted
        FROM assets a
        LEFT JOIN asset_depreciations d ON d.asset_id = a.id
       WHERE a.tenant_id = ${tenantId} AND a.kind <> 'fixed_asset' AND a.start_date <= ${asOf}::date
       GROUP BY a.id`.execute(trx);
    const p: Period = periodOf(asOf);
    const byAccount = new Map<string, { short: number; long: number }>();
    for (const r of res.rows) {
      const calc = calcOf(r);
      const posted = cents(r.posted);
      const remaining = (calc.depreciableAmount ?? calc.originalCost) - calc.openingAccumulated - posted;
      if (remaining <= 0 || (calc.disposedDate && calc.disposedDate <= asOf)) continue;
      const next12 = scheduleAfter(calc, p, posted, 12).reduce((s, x) => s + x, 0);
      const cur = byAccount.get(r.depreciation_account) ?? { short: 0, long: 0 };
      cur.short += Math.min(next12, remaining);
      cur.long += Math.max(remaining - next12, 0);
      byAccount.set(r.depreciation_account, cur);
    }
    return byAccount;
  },
};

/* ------------------------------------------------------------------ tính một tháng cho một bộ sổ */

interface PostLine { branchId: string; expense: string; credit: string; costItem: string | null; department: string | null; contract: string | null; cents: number; kind: string; catchUp?: boolean }

async function runPeriod(trx: Db, auth: AuthContext, p: Period, catchUp = false) {
  const idx = monthIndex(p);
  const assets = await sql<CalcRow & {
    id: string; code: string; name: string; kind: string; branch_id: string; depreciation_account: string; expense_account: string;
    cost_item_code: string | null; department_code: string | null; contract_code: string | null;
  }>`
    SELECT a.id, a.code, a.name, a.kind, a.branch_id, a.start_date::text, a.original_cost, a.depreciable_amount, a.useful_life_months, a.monthly_amount,
           a.opening_accumulated, a.opening_as_of::text, a.opening_remaining_months, a.status, a.disposed_date::text, a.depreciation_account, a.expense_account,
           a.cost_item_code, a.department_code, a.contract_code
      FROM assets a
     WHERE a.tenant_id = ${auth.tenantId} AND a.start_date <= ${lastDayOf(p)}::date
     ORDER BY a.code`.execute(trx);
  const ids = assets.rows.map((a) => a.id);
  const [posted, events, allocations, overrides, branchRows] = ids.length
    ? await Promise.all([
        trx.selectFrom('asset_depreciations').select(['asset_id', 'year', 'month', 'amount', 'covers_from']).where('asset_id', 'in', ids).execute(),
        trx.selectFrom('asset_events').select(['asset_id', 'kind', 'event_date', 'payload']).where('asset_id', 'in', ids).where('kind', 'in', ['revaluation', 'transfer']).orderBy('event_date').orderBy('id').execute(),
        trx.selectFrom('asset_allocations').selectAll().where('asset_id', 'in', ids).orderBy('line_no').execute(),
        trx.selectFrom('asset_depreciation_overrides').select(['asset_id', 'amount']).where('year', '=', p.year).where('month', '=', p.month).where('asset_id', 'in', ids).execute(),
        trx.selectFrom('branches').select(['id', 'code']).where('tenant_id', '=', auth.tenantId).execute(),
      ])
    : [[], [], [], [], await trx.selectFrom('branches').select(['id', 'code']).where('tenant_id', '=', auth.tenantId).execute()];
  const branchCode = new Map(branchRows.map((b) => [b.id, b.code]));
  const postedBy = new Map<string, Map<number, number>>();
  for (const r of posted) {
    const m = postedBy.get(r.asset_id) ?? new Map<number, number>();
    m.set(r.year * 12 + r.month - 1, cents(r.amount));
    postedBy.set(r.asset_id, m);
  }
  const overrideBy = new Map(overrides.map((o) => [o.asset_id, cents(o.amount)]));
  // Tháng đã được dòng "trích bổ sung" của một tháng sau bao gồm (trừ tháng đang tính: sẽ tính lại).
  const coveredBy = new Map<string, Set<number>>();
  for (const r of posted) {
    const at = r.year * 12 + r.month - 1;
    if (r.covers_from === null || at === idx) continue;
    const s = coveredBy.get(r.asset_id) ?? new Set<number>();
    for (let i = r.covers_from; i < at; i++) s.add(i);
    coveredBy.set(r.asset_id, s);
  }

  const missing: { assetCode: string; firstMissing: string; months: number }[] = [];
  const items: { a: (typeof assets.rows)[number]; cents: number; overridden: boolean; catchUp: number; coversFrom: number | null }[] = [];
  const lines: PostLine[] = [];
  for (const a of assets.rows) {
    const months = postedBy.get(a.id) ?? new Map<number, number>();
    const sumBefore = (i: number) => [...months.entries()].filter(([k]) => k < i).reduce((s, [, v]) => s + v, 0);
    const evs = events.filter((e) => e.asset_id === a.id);
    const calc = calcOf(a, buildRevaluations(a, evs, sumBefore));
    const taxMonthly: number | null = null;
    // Tháng thiếu: chưa có dòng trích, chưa được dồn ở tháng sau, và theo công thức lẽ ra có số trích.
    const covered = coveredBy.get(a.id) ?? new Set<number>();
    const gaps: number[] = [];
    let pending = 0;
    for (let i = monthIndex(firstChargePeriod(calc)); i < idx; i++) {
      if (months.has(i) || covered.has(i)) continue;
      const c = chargeFor(calc, fromIndex(i), sumBefore(i) + pending, taxMonthly);
      if (c > 0) { gaps.push(i); pending += c; }
    }
    const caught = catchUp ? pending : 0;
    if (!catchUp && gaps.length) missing.push({ assetCode: a.code, firstMissing: periodLabel(fromIndex(gaps[0]!)), months: gaps.length });
    const computed = chargeFor(calc, p, sumBefore(idx) + caught, taxMonthly) + caught;
    const ov = overrideBy.get(a.id);
    const value = ov ?? computed;
    items.push({ a, cents: value, overridden: ov !== undefined, catchUp: ov !== undefined ? 0 : caught, coversFrom: ov === undefined && caught > 0 ? gaps[0]! : null });
    if (value <= 0) continue;

    // Điều chuyển trong tháng: chia theo số ngày dùng ở mỗi chi nhánh.
    const transfers = evs.filter((e) => e.kind === 'transfer');
    const segments = transfers.length
      ? [{ from: '0001-01-01', branchId: String(transfers[0]!.payload.fromBranchId) }, ...transfers.map((t) => ({ from: String(t.event_date), branchId: String(t.payload.toBranchId) }))]
      : [{ from: '0001-01-01', branchId: a.branch_id }];
    const pStart = firstDayOf(p);
    const usedFrom = a.start_date > pStart ? a.start_date : pStart;
    const usedTo = a.disposed_date && a.disposed_date <= lastDayOf(p) ? addDays(a.disposed_date, -1) : lastDayOf(p);
    const rules = allocations.filter((l) => l.asset_id === a.id);
    for (const [segBranch, segCents] of splitByDays(value, p, usedFrom, usedTo, segments)) {
      if (!segCents) continue;
      const lineRules = rules.length
        ? rules.map((l) => ({ percent: toNumber(l.percent), branchId: l.branch_id ?? segBranch, expense: l.expense_account, costItem: l.cost_item_code, department: l.department_code, contract: l.contract_code }))
        : [{ percent: 100, branchId: segBranch, expense: a.expense_account, costItem: a.cost_item_code, department: a.department_code, contract: a.contract_code }];
      const parts = splitByPercent(segCents, lineRules.map((l) => l.percent));
      const caughtShare = ov === undefined && caught && value ? caught / value : 0;
      lineRules.forEach((l, i) => {
        if (!parts[i]) return;
        // Phần dồn của các tháng trước tách dòng riêng để diễn giải rõ ("trích bổ sung").
        const share = Math.round((parts[i]! * caughtShare) / 100) * 100;
        const current = parts[i]! - share;
        if (current) lines.push({ branchId: l.branchId, expense: l.expense, credit: a.depreciation_account, costItem: l.costItem, department: l.department, contract: l.contract, cents: current, kind: a.kind });
        if (share) lines.push({ branchId: l.branchId, expense: l.expense, credit: a.depreciation_account, costItem: l.costItem, department: l.department, contract: l.contract, cents: share, kind: a.kind, catchUp: true });
      });
    }
  }

  // Tính lại tháng: xoá số trích cũ của tháng, ghi lại.
  await trx.deleteFrom('asset_depreciations').where('tenant_id', '=', auth.tenantId).where('year', '=', p.year).where('month', '=', p.month).execute();
  const toInsert = items.filter((i) => i.cents > 0 || i.overridden);
  if (toInsert.length) {
    await trx.insertInto('asset_depreciations').values(toInsert.map((i) => ({ tenant_id: auth.tenantId, asset_id: i.a.id, year: p.year, month: p.month, amount: fromCents(i.cents), covers_from: i.coversFrom, event_id: null }))).execute();
  }

  const accounts = await accountRepository.mapByCode(trx, auth.tenantId);
  const byBranch = new Map<string, PostLine[]>();
  for (const l of lines) byBranch.set(l.branchId, [...(byBranch.get(l.branchId) ?? []), l]);
  // Chi nhánh từng có chứng từ khấu hao tháng này nhưng nay không còn số trích: vẫn phải đảo bút toán cũ.
  const prior = await trx.selectFrom('accounting_events').select('branch_id')
    .where('tenant_id', '=', auth.tenantId).where('doc_type', '=', 'depreciation').where('doc_key', 'like', `depreciation:%:${periodLabel(p)}`).execute();
  for (const r of prior) if (!byBranch.has(r.branch_id)) byBranch.set(r.branch_id, []);

  const branches = [];
  for (const [branchId, ls] of byBranch) {
    branches.push(await postBranch(trx, auth, { p, branchId, branchCode: branchCode.get(branchId) ?? branchId, lines: ls, accounts }));
  }
  branches.sort((a, b) => a.branchCode.localeCompare(b.branchCode));
  const out = items.filter((c) => c.cents > 0 || c.overridden).map((c) => ({ code: c.a.code, name: c.a.name, kind: c.a.kind, branchCode: branchCode.get(c.a.branch_id) ?? '', amount: fromCents(c.cents), catchUp: fromCents(c.catchUp), overridden: c.overridden, expenseAccount: c.a.expense_account, creditAccount: c.a.depreciation_account }));
  return { items: out, branches, missing, catchUpTotal: fromCents(items.reduce((s, c) => s + c.catchUp, 0)), catchUpAssets: items.filter((c) => c.coversFrom !== null).length, total: fromCents(items.reduce((s, c) => s + c.cents, 0)) };
}

async function postBranch(
  trx: Db,
  auth: AuthContext,
  a: { p: Period; branchId: string; branchCode: string; lines: PostLine[]; accounts: Awaited<ReturnType<typeof accountRepository.mapByCode>> },
) {
  const label = periodLabel(a.p);
  const docKey = `depreciation:${a.branchCode}:${label}`;
  const existing = await documentRepository.findByKeyForUpdate(trx, auth.tenantId, docKey);
  let reversed = 0;
  if (existing) {
    for (const e of await ledgerRepository.findActiveEntriesBySource(trx, auth.tenantId, existing.id)) {
      await ledgerService.reverse(trx, auth.tenantId, auth.actor, e.id, a.accounts, 'Tính lại khấu hao, phân bổ');
      reversed += 1;
    }
  }

  // Gộp theo (TK chi phí, TK ghi Có, khoản mục, bộ phận, hợp đồng).
  const groups = new Map<string, { expense: string; credit: string; costItem: string | null; department: string | null; contract: string | null; cents: number; kinds: Set<string>; catchUp: boolean }>();
  for (const l of a.lines) {
    const k = [l.expense, l.credit, l.costItem ?? '', l.department ?? '', l.contract ?? '', l.catchUp ? 'bs' : ''].join('|');
    const g = groups.get(k) ?? { expense: l.expense, credit: l.credit, costItem: l.costItem, department: l.department, contract: l.contract, cents: 0, kinds: new Set<string>(), catchUp: Boolean(l.catchUp) };
    g.cents += l.cents;
    g.kinds.add(l.kind);
    groups.set(k, g);
  }
  const mm = `${String(a.p.month).padStart(2, '0')}/${a.p.year}`;
  const draft: DraftLine[] = [];
  let pairNo = 0;
  for (const g of groups.values()) {
    if (g.cents <= 0) continue;
    pairNo += 1;
    const amount = fromCents(g.cents);
    const what = g.kinds.has('fixed_asset') && g.kinds.size === 1 ? 'Khấu hao TSCĐ' : g.kinds.has('fixed_asset') ? 'Khấu hao, phân bổ' : 'Phân bổ chi phí';
    const description = g.catchUp ? `${what} trích bổ sung các tháng trước chưa trích (ghi vào tháng ${mm})` : `${what} tháng ${mm}`;
    const dims: Record<string, string> = {};
    if (g.costItem) dims.costItem = g.costItem;
    if (g.department) dims.department = g.department;
    if (g.contract) dims.contract = g.contract;
    draft.push({ accountCode: g.expense, debit: amount, credit: 0, pairNo, part: 'other', description, dims });
    draft.push({ accountCode: g.credit, debit: 0, credit: amount, pairNo, part: 'other', description });
  }

  if (!draft.length) {
    if (existing) {
      await documentRepository.update(trx, existing.id, { status: 'cancelled', error_message: 'Tính lại: tháng này không còn số trích' });
      await logPosting(trx, { tenantId: auth.tenantId, eventId: existing.id, docType: 'depreciation', docNo: existing.doc_no, version: existing.version, action: 'cancel', reversed, message: 'Tính lại: tháng này không còn số trích', actor: auth.actor });
    }
    return { branchCode: a.branchCode, status: 'empty' as const, total: 0 };
  }
  const total = fromCents(draft.reduce((s, l) => s + toCents(l.debit), 0));
  const docNo = `KH ${mm} ${a.branchCode}`;
  const docDate = lastDayOf(a.p);
  const version = (existing?.version ?? 0) + 1;
  const description = `Khấu hao TSCĐ, phân bổ CCDC và chi phí trả trước tháng ${mm}`;
  const fields = { version, branch_id: a.branchId, doc_date: docDate, total, payload: JSON.stringify({ period: label, branchCode: a.branchCode, description, method: 'straight-line' }) };
  let docId: string;
  if (existing) {
    docId = existing.id;
    await documentRepository.archiveVersion(trx, existing.id, existing.version, existing.payload, existing.received_at);
    await documentRepository.update(trx, existing.id, { ...fields, received_at: new Date() });
  } else {
    docId = (await documentRepository.insert(trx, { tenant_id: auth.tenantId, source_system: 'manual', doc_key: docKey, doc_type: 'depreciation', doc_no: docNo, partner_id: null, invoice_no: null, ...fields })).id;
  }
  const entry = await ledgerService.post(trx, auth.tenantId, auth.actor, { branchId: a.branchId, docType: 'depreciation', docNo, docDate, postingDate: docDate, description, sourceDocumentId: docId, sourceVersion: version, lines: draft }, a.accounts);
  await documentRepository.update(trx, docId, { status: 'posted', posted_at: new Date(), posted_version: version, error_message: null });
  await logPosting(trx, { tenantId: auth.tenantId, eventId: docId, docType: 'depreciation', docNo, version, action: existing ? 'repost' : 'post', entryIds: [entry.id], reversed, total, actor: auth.actor });
  await writeAudit(trx, { tenantId: auth.tenantId, actor: auth.actor, action: 'depreciation.run', objectType: 'source_document', objectId: docKey, after: { version, total } });
  return { branchCode: a.branchCode, status: 'posted' as const, docNo, total };
}
