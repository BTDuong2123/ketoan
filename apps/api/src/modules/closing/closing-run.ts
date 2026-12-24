/** Chạy kết chuyển, chốt năm (ghi sổ). */
import { fromCents, toCents, type ClosingRunInput, type YearEndRunInput } from '@ketoan/contracts';
import { sql } from 'kysely';
import { db, toNumber, type Db } from '../../db/client.js';
import { Errors } from '../../core/errors.js';
import { writeAudit } from '../../core/audit.js';
import type { AuthContext } from '../../core/auth.js';
import type { Account } from '../../db/types.js';
import { accountRepository } from '../accounts/account.repository.js';
import { documentRepository } from '../documents/document.repository.js';
import { ledgerRepository } from '../ledger/ledger.repository.js';
import { ledgerService } from '../ledger/ledger.service.js';
import type { DraftLine } from '../ledger/ledger.types.js';
import { type ClosingRunResult, monthLabel, docKeyOf, legacyKeysOf, closingInputs, compute, actualResiduals, likes, sourcePrefixes, type ClosingSources, sourceFingerprints, type ClosingPreview, type StaleReason, type ClosingLine, tracksPartner } from './closing-compute.js';
import { scope, assertRulesUsable, RESULT_PREFIX } from './closing-rules.js';
import { unclosedBefore, type StoredPayload } from './closing-history.js';

/** Chứng từ khoá cũ còn hiệu lực: đảo bút toán và huỷ, để không ghi trùng với chứng từ khoá mới. */
async function retireLegacy(trx: Db, auth: AuthContext, keys: string[], accounts: Map<string, Account>, reason: string) {
  for (const k of keys) {
    const legacy = await documentRepository.findByKeyForUpdate(trx, auth.tenantId, k);
    if (!legacy || legacy.status === 'cancelled') continue;
    for (const e of await ledgerRepository.findActiveEntriesBySource(trx, auth.tenantId, legacy.id)) {
      await ledgerService.reverse(trx, auth.tenantId, auth.actor, e.id, accounts, reason);
    }
    await documentRepository.update(trx, legacy.id, { status: 'cancelled', error_message: 'Thay bằng chứng từ khoá mới' });
  }
}

/** Kết chuyển (hoặc kết chuyển lại) một chi nhánh, một kỳ, trong một giao dịch. */
async function runOne(auth: AuthContext, branchCode: string, period: string): Promise<ClosingRunResult> {
  return db.transaction().execute(async (trx) => {
    const s = await scope(trx, auth, { period, branchCodes: [branchCode] });
    assertRulesUsable(s.ruleSet, s.accounts);
    const rules = s.ruleSet.rules;
    const b = s.branches[0]!;
    const blockers = await unclosedBefore(trx, auth.tenantId, b, period, rules);
    if (blockers.length) {
      // Không ném lỗi: chạy nhiều chi nhánh thì chi nhánh khác vẫn kết chuyển được.
      return {
        branchCode: b.code, period, status: 'blocked', lines: 0, total: 0, profit: null, residuals: [], blockers,
        message: `Còn ${blockers.map(monthLabel).join(', ')} chưa kết chuyển; kết chuyển lần lượt từng tháng, tháng trước xong mới đến tháng sau`,
      };
    }
    const docKey = docKeyOf(b.code, period);
    const existing = await documentRepository.findByKeyForUpdate(trx, auth.tenantId, docKey);
    if (existing) {
      for (const e of await ledgerRepository.findActiveEntriesBySource(trx, auth.tenantId, existing.id)) {
        await ledgerService.reverse(trx, auth.tenantId, auth.actor, e.id, s.accounts, 'Kết chuyển lại');
      }
    }
    await retireLegacy(trx, auth, legacyKeysOf('closing', b.code, period), s.accounts, 'Kết chuyển lại');
    // Giờ bắt đầu giao dịch (= created_at của bút toán ghi trong giao dịch này), dạng ISO UTC đủ micro giây.
    const asOf = (await sql<{ t: string }>`SELECT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS t`.execute(trx)).rows[0]!.t;
    const inputs = await closingInputs(trx, rules, { tenantId: auth.tenantId, branchId: b.id, from: s.range.from, to: s.range.to });
    const c = compute(rules, inputs, s.accounts, s.range.label);
    if (!c.lines.length) {
      if (existing) await documentRepository.update(trx, existing.id, { status: 'cancelled', error_message: 'Kết chuyển lại: kỳ không còn số để kết chuyển' });
      const residuals = await actualResiduals(trx, rules, { tenantId: auth.tenantId, branchId: b.id, to: s.range.to });
      return { branchCode: b.code, period, status: 'empty', lines: 0, total: 0, profit: c.profit, residuals };
    }

    const entryCount = await sql<{ n: string }>`
      SELECT COUNT(DISTINCT l.entry_id) AS n
        FROM ledger_lines l JOIN ledger_entries e ON e.id = l.entry_id
       WHERE l.tenant_id = ${auth.tenantId} AND l.branch_id = ${b.id} AND l.posting_date BETWEEN ${s.range.from}::date AND ${s.range.to}::date
         AND e.doc_type <> 'closing' AND l.account_code LIKE ANY(${likes(sourcePrefixes(rules))}::text[])`.execute(trx);
    const sources: ClosingSources = { asOf, entryCount: Number(entryCount.rows[0]?.n ?? 0), ...sourceFingerprints(rules, inputs) };

    const docNo = `KC ${s.range.label} ${b.code}`;
    const version = (existing?.version ?? 0) + 1;
    const payload = {
      period, branchCode: b.code, profit: c.profit, description: `Kết chuyển lãi lỗ ${s.range.label}`, lines: c.lines,
      rulesVersion: s.ruleSet.version, rulesHash: s.ruleSet.hash, rules, sources, residuals: c.residuals,
    };
    const fields = { version, branch_id: b.id, doc_date: s.range.to, total: c.total, payload: JSON.stringify(payload) };
    let docId: string;
    if (existing) {
      docId = existing.id;
      await documentRepository.archiveVersion(trx, existing.id, existing.version, existing.payload, existing.received_at);
      await documentRepository.update(trx, existing.id, { ...fields, received_at: new Date() });
    } else {
      docId = (await documentRepository.insert(trx, { tenant_id: auth.tenantId, source_system: 'manual', doc_key: docKey, doc_type: 'closing', doc_no: docNo, partner_id: null, invoice_no: null, created_by: auth.actor, ...fields })).id;
    }
    const lines: DraftLine[] = c.lines.flatMap((l, i) => [
      { accountCode: l.debitAccount, debit: l.amount, credit: 0, pairNo: i + 1, part: 'other' as const, partnerId: partnerFor(s.accounts, l.debitAccount, l.partnerId), description: l.description, dims: dimsForLedger(l) },
      { accountCode: l.creditAccount, debit: 0, credit: l.amount, pairNo: i + 1, part: 'other' as const, partnerId: partnerFor(s.accounts, l.creditAccount, l.partnerId), description: l.description, dims: dimsForLedger(l) },
    ]);
    await ledgerService.post(
      trx,
      auth.tenantId,
      auth.actor,
      { branchId: b.id, docType: 'closing', docNo, docDate: s.range.to, postingDate: s.range.to, description: `Kết chuyển lãi lỗ ${s.range.label}`, sourceDocumentId: docId, sourceVersion: version, lines },
      s.accounts,
    );

    // Tự kiểm tra trên sổ cái: 911 phải hết số dư (không thì huỷ cả lần chạy); doanh thu, chi phí còn số dư thì báo.
    const residuals = await actualResiduals(trx, rules, { tenantId: auth.tenantId, branchId: b.id, to: s.range.to });
    const left911 = residuals.filter((r) => r.account.startsWith(RESULT_PREFIX));
    if (left911.length) {
      throw Errors.posting(`Sau kết chuyển tài khoản 911 của ${b.code} vẫn còn số dư, chưa ghi gì. Kiểm tra bút toán kết chuyển mẫu`, left911.map((r) => `${r.account}: ${r.balance}`));
    }
    if (JSON.stringify(residuals) !== JSON.stringify(c.residuals)) {
      await documentRepository.update(trx, docId, { payload: JSON.stringify({ ...payload, residuals }) });
    }
    await documentRepository.update(trx, docId, { status: 'posted', posted_at: new Date(), error_message: null });
    await writeAudit(trx, { tenantId: auth.tenantId, actor: auth.actor, action: 'closing.run', objectType: 'source_document', objectId: docKey, after: { version, total: c.total, profit: c.profit, rulesVersion: s.ruleSet.version, entryCount: sources.entryCount, residuals: residuals.length } });
    return { branchCode: b.code, period, status: 'posted', docNo, lines: c.lines.length, total: c.total, profit: c.profit, residuals };
  });
}

/** Các kỳ sau `period` (cùng năm) của chi nhánh đang có chứng từ kết chuyển hiệu lực, theo thứ tự tháng. */
async function laterClosedPeriods(trx: Db, tenantId: string, branchCode: string, period: string): Promise<string[]> {
  const rows = await sql<{ p: string }>`
    SELECT DISTINCT d.payload->>'period' AS p
      FROM accounting_events d JOIN branches br ON br.id = d.branch_id
     WHERE d.tenant_id = ${tenantId} AND br.code = ${branchCode} AND d.doc_type = 'closing' AND d.status = 'posted'
       AND d.payload->>'kind' IS NULL AND d.payload->>'period' > ${period} AND d.payload->>'period' LIKE ${period.slice(0, 4) + '-%'}
     ORDER BY 1`.execute(trx);
  return rows.rows.map((r) => r.p);
}

/** Xem trước, chạy kết chuyển kỳ, chốt năm. */
export const closingRuns = {
  /** Xem trước: các bút toán sẽ sinh, lãi lỗ, tháng trước chưa kết chuyển, số còn lại, kết chuyển cũ đã lỗi thời. Không ghi gì. */
  async preview(auth: AuthContext, input: ClosingRunInput): Promise<ClosingPreview[]> {
    const s = await scope(db, auth, input);
    assertRulesUsable(s.ruleSet, s.accounts);
    const rules = s.ruleSet.rules;
    const out: ClosingPreview[] = [];
    for (const b of s.branches) {
      const inputs = await closingInputs(db, rules, { tenantId: auth.tenantId, branchId: b.id, from: s.range.from, to: s.range.to });
      let current: { payload: unknown } | null = null;
      for (const k of [docKeyOf(b.code, input.period), ...legacyKeysOf('closing', b.code, input.period)]) {
        const d = await documentRepository.findByKey(db, auth.tenantId, k);
        if (d?.status === 'posted') current = d;
      }
      const staleReasons: StaleReason[] = [];
      const stored = current?.payload as StoredPayload | undefined;
      if (stored?.sources) {
        const now = sourceFingerprints(rules, inputs);
        if (now.fingerprint !== stored.sources.fingerprint) staleReasons.push('data');
        if (now.openingFingerprint !== stored.sources.openingFingerprint) staleReasons.push('opening');
      }
      if (stored?.rulesHash && stored.rulesHash !== s.ruleSet.hash) staleReasons.push('rules');
      const blockers = await unclosedBefore(db, auth.tenantId, b, input.period, rules);
      out.push({ branchCode: b.code, branchName: b.name, ...compute(rules, inputs, s.accounts, s.range.label), alreadyClosed: Boolean(current), staleReasons, blockers });
    }
    return out;
  },

  /**
   * Kết chuyển (hoặc kết chuyển lại) từng chi nhánh; mỗi chi nhánh, mỗi kỳ một giao dịch riêng.
   * cascade: kết chuyển xong thì kết chuyển lại luôn các tháng sau (cùng năm) đã kết chuyển của chi nhánh, vì số dư đầu
   * 911 của các tháng đó vừa đổi; tháng nào lỗi (kỳ đã khoá…) thì dừng dây chuyền của chi nhánh đó và báo.
   */
  async run(auth: AuthContext, input: ClosingRunInput): Promise<ClosingRunResult[]> {
    const results: ClosingRunResult[] = [];
    for (const branchCode of [...new Set(input.branchCodes)]) {
      const first = await runOne(auth, branchCode, input.period);
      results.push(first);
      if (!input.cascade || first.status === 'blocked') continue;
      for (const p of await laterClosedPeriods(db, auth.tenantId, branchCode, input.period)) {
        try {
          const r = await runOne(auth, branchCode, p);
          results.push({ ...r, cascaded: true });
          if (r.status === 'blocked') break;
        } catch (e) {
          results.push({ branchCode, period: p, status: 'error', lines: 0, total: 0, profit: null, residuals: [], cascaded: true, message: e instanceof Error ? e.message : String(e) });
          break;
        }
      }
    }
    return results;
  },

  /**
   * Kết chuyển lợi nhuận năm trước (4212 → 4211) cho năm mới `year`, từng chi nhánh một giao dịch.
   * Số chuyển = số dư tài khoản nguồn (gồm tài khoản con) đến hết 31/12 năm trước; dư Có (lãi): Nợ nguồn / Có đích;
   * dư Nợ (lỗ): Nợ đích / Có nguồn. Ghi ngày 01/01. Chạy lại: bút toán cũ được đảo rồi ghi lại.
   */
  async yearEnd(auth: AuthContext, input: YearEndRunInput) {
    const accounts = await accountRepository.mapByCode(db, auth.tenantId);
    const target = accounts.get(input.toAccount);
    if (!target) throw Errors.validation(`Tài khoản ${input.toAccount} không có trong danh mục`);
    if (!target.is_posting) throw Errors.validation(`Tài khoản ${input.toAccount} là tài khoản tổng hợp, hãy chọn tài khoản chi tiết`);
    const prevEnd = `${input.year - 1}-12-31`;
    const docDate = `${input.year}-01-01`;
    const label = `năm ${input.year - 1}`;
    const results: { branchCode: string; status: 'posted' | 'empty' | 'preview'; docNo?: string; lines: { account: string; balance: number }[]; total: number }[] = [];
    for (const branchCode of [...new Set(input.branchCodes)]) {
      const r = await db.transaction().execute(async (trx) => {
        const s = await scope(trx, auth, { period: `${input.year}-01`, branchCodes: [branchCode] });
        const b = s.branches[0]!;
        const res = await sql<{ account_code: string; bal: string }>`
          SELECT l.account_code, SUM(l.credit - l.debit) AS bal
            FROM ledger_lines l
           WHERE l.tenant_id = ${auth.tenantId} AND l.branch_id = ${b.id}
             AND l.posting_date <= ${prevEnd}::date AND l.account_code LIKE ${input.fromAccount + '%'} AND l.account_code <> ${input.toAccount}
           GROUP BY 1 HAVING SUM(l.credit - l.debit) <> 0 ORDER BY 1`.execute(trx);
        const rows = res.rows.map((x) => ({ account: x.account_code, cents: toCents(toNumber(x.bal)) }));
        const lines = rows.map((x) => ({ account: x.account, balance: fromCents(x.cents) }));
        const total = fromCents(rows.reduce((t, x) => t + Math.abs(x.cents), 0));
        if (input.dryRun) return { branchCode: b.code, status: 'preview' as const, lines, total };
        const docKey = `closing-year:${b.code}:${input.year}`;
        const existing = await documentRepository.findByKeyForUpdate(trx, auth.tenantId, docKey);
        if (existing) {
          for (const e of await ledgerRepository.findActiveEntriesBySource(trx, auth.tenantId, existing.id)) {
            await ledgerService.reverse(trx, auth.tenantId, auth.actor, e.id, s.accounts, 'Kết chuyển lại lợi nhuận năm trước');
          }
        }
        await retireLegacy(trx, auth, legacyKeysOf('closing-year', b.code, String(input.year)), s.accounts, 'Kết chuyển lại lợi nhuận năm trước');
        if (!rows.length) {
          if (existing) await documentRepository.update(trx, existing.id, { status: 'cancelled', error_message: 'Kết chuyển lại: không còn số dư để chuyển' });
          return { branchCode: b.code, status: 'empty' as const, lines, total: 0 };
        }
        const description = `Kết chuyển lợi nhuận ${label} sang lợi nhuận năm trước`;
        const docNo = `KC LN ${input.year - 1} ${b.code}`;
        const version = (existing?.version ?? 0) + 1;
        const payloadLines = rows.map((x) => (x.cents > 0
          ? { debitAccount: x.account, creditAccount: input.toAccount, amount: fromCents(x.cents), description }
          : { debitAccount: input.toAccount, creditAccount: x.account, amount: fromCents(-x.cents), description }));
        const fields = { version, branch_id: b.id, doc_date: docDate, total, payload: JSON.stringify({ kind: 'year-end', period: `${input.year}-01`, branchCode: b.code, description, lines: payloadLines }) };
        let docId: string;
        if (existing) {
          docId = existing.id;
          await documentRepository.archiveVersion(trx, existing.id, existing.version, existing.payload, existing.received_at);
          await documentRepository.update(trx, existing.id, { ...fields, received_at: new Date() });
        } else {
          docId = (await documentRepository.insert(trx, { tenant_id: auth.tenantId, source_system: 'manual', doc_key: docKey, doc_type: 'closing', doc_no: docNo, partner_id: null, invoice_no: null, created_by: auth.actor, ...fields })).id;
        }
        const draft: DraftLine[] = payloadLines.flatMap((l, i) => [
          { accountCode: l.debitAccount, debit: l.amount, credit: 0, pairNo: i + 1, part: 'other' as const, partnerId: null, description, dims: {} },
          { accountCode: l.creditAccount, debit: 0, credit: l.amount, pairNo: i + 1, part: 'other' as const, partnerId: null, description, dims: {} },
        ]);
        await ledgerService.post(trx, auth.tenantId, auth.actor, { branchId: b.id, docType: 'closing', docNo, docDate, postingDate: docDate, description, sourceDocumentId: docId, sourceVersion: version, lines: draft }, s.accounts);
        await documentRepository.update(trx, docId, { status: 'posted', posted_at: new Date(), error_message: null });
        await writeAudit(trx, { tenantId: auth.tenantId, actor: auth.actor, action: 'closing.year_end', objectType: 'source_document', objectId: docKey, after: { version, total } });
        return { branchCode: b.code, status: 'posted' as const, docNo, lines, total };
      });
      results.push(r);
    }
    return results;
  },
};

/** Chiều phân tích của dòng kết chuyển khi ghi sổ (bỏ chiều trống). */
function dimsForLedger(l: ClosingLine): Record<string, string> {
  return Object.fromEntries(Object.entries({ costItem: l.costItem, department: l.department, contract: l.contract }).filter(([, v]) => v));
}

/** Đối tượng chỉ gắn vào phía tài khoản có theo dõi đối tượng. */
function partnerFor(accounts: Map<string, Account>, code: string, partnerId: string | null): string | null {
  return tracksPartner(accounts.get(code)) ? partnerId : null;
}
