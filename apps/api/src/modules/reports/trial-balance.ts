/** Bảng cân đối phát sinh. */
import { fromCents, toCents } from '@ketoan/contracts';
import { db, toNumber } from '../../db/client.js';
import type { AuthContext } from '../../core/auth.js';
import { accountRepository } from '../accounts/account.repository.js';
import { reportRepository } from './report.repository.js';
import { resolveScope, type Cents, split, zero, tracksPartner, add } from './report-common.js';

export interface TrialBalanceRow {
  code: string;
  name: string;
  level: number;
  isPosting: boolean;
  openingDebit: number;
  openingCredit: number;
  debit: number;
  credit: number;
  closingDebit: number;
  closingCredit: number;
}

/** Bảng cân đối phát sinh. */
export const trialBalanceReport = {
  /** Bảng cân đối số phát sinh. */
  async trialBalance(auth: AuthContext, q: { from: string; to: string; branchCodes?: string[]; account?: string; postingOnly?: boolean }): Promise<{ rows: TrialBalanceRow[]; totals: Omit<TrialBalanceRow, 'code' | 'name' | 'level' | 'isPosting'> }> {
    const { branchIds } = await resolveScope(auth, q.branchCodes);
    const [raw, accounts] = await Promise.all([
      reportRepository.balances(db, { tenantId: auth.tenantId, from: q.from, to: q.to, branchIds, accountPrefix: q.account }),
      accountRepository.mapByCode(db, auth.tenantId),
    ]);

    // 1. Cộng theo tài khoản chi tiết; tài khoản theo dõi đối tượng thì tách dư theo từng đối tượng.
    const leaf = new Map<string, Cents>();
    for (const r of raw) {
      const acc = accounts.get(r.account_code);
      const opening = toCents(toNumber(r.opening));
      const d = toCents(toNumber(r.debit));
      const c = toCents(toNumber(r.credit));
      const [od, oc] = split(opening);
      const [cd, cc] = split(opening + d - c);
      const cur = leaf.get(r.account_code) ?? zero();
      if (tracksPartner(acc)) {
        add(cur, { od, oc, d, c, cd, cc });
      } else {
        // Không theo dõi đối tượng: cộng ròng, tách bên ở bước sau.
        cur.od += opening; cur.d += d; cur.c += c;
      }
      leaf.set(r.account_code, cur);
    }
    for (const [code, v] of leaf) {
      if (tracksPartner(accounts.get(code))) continue;
      const net = v.od;
      [v.od, v.oc] = split(net);
      [v.cd, v.cc] = split(net + v.d - v.c);
    }

    // 2. Cuộn lên tài khoản mẹ.
    const all = new Map<string, Cents>();
    for (const [code, v] of leaf) {
      let cur: string | null | undefined = code;
      const guard = new Set<string>();
      while (cur && !guard.has(cur)) {
        guard.add(cur);
        const acc = all.get(cur) ?? zero();
        add(acc, v);
        all.set(cur, acc);
        cur = accounts.get(cur)?.parent_code;
      }
    }

    const rows: TrialBalanceRow[] = [...all.entries()]
      .map(([code, v]) => {
        const a = accounts.get(code);
        return {
          code,
          name: a?.name ?? '(chưa khai báo)',
          level: a?.level ?? 1,
          isPosting: a?.is_posting ?? true,
          openingDebit: fromCents(v.od),
          openingCredit: fromCents(v.oc),
          debit: fromCents(v.d),
          credit: fromCents(v.c),
          closingDebit: fromCents(v.cd),
          closingCredit: fromCents(v.cc),
        };
      })
      .filter((r) => !q.postingOnly || r.isPosting)
      .filter((r) => r.openingDebit || r.openingCredit || r.debit || r.credit || r.closingDebit || r.closingCredit)
      .sort((a, b) => a.code.localeCompare(b.code));

    // Dòng tổng = tổng các tài khoản cấp 1.
    const totals = zero();
    for (const [code, v] of all) if (!accounts.get(code)?.parent_code) add(totals, v);
    return {
      rows,
      totals: {
        openingDebit: fromCents(totals.od),
        openingCredit: fromCents(totals.oc),
        debit: fromCents(totals.d),
        credit: fromCents(totals.c),
        closingDebit: fromCents(totals.cd),
        closingCredit: fromCents(totals.cc),
      },
    };
  },
};
