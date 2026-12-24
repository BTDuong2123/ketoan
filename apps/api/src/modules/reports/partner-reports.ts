/** Bảng kê hoá đơn, số dư công nợ theo đối tượng. */
import { fromCents, toCents } from '@ketoan/contracts';
import { db, toNumber } from '../../db/client.js';
import type { AuthContext } from '../../core/auth.js';
import { accountRepository } from '../accounts/account.repository.js';
import { reportRepository, type BalanceRow } from './report.repository.js';
import { resolveScope, tracksPartner, NO_PARTNER, zero, type Cents, split, add } from './report-common.js';

/** Một dòng của báo cáo thuế ra / thuế vào. */
export interface TaxReportRow { invoiceForm: string; invoiceSerial: string; invoiceNo: string; invoiceDate: string; docNo: string; docDate: string; docType: string; buyerName: string; buyerTaxCode: string; partnerCode: string; partnerName: string; branchCode: string; taxRate: number; amount: number; tax: number; sourceDocumentId: string }

/** Bảng kê hoá đơn. */
export const salesInvoiceReport = {
  /**
   * Báo cáo thuế ra (direction=output) / thuế vào (direction=input): bảng kê hoá đơn theo nhóm thuế suất.
   *
   * Nhóm thuế ra: 1. Không chịu thuế | 2. Thuế suất 0% | 3. Thuế suất 5% | 4. Thuế suất 10% (gồm cả 8%).
   * Nhóm thuế vào: 1. Dùng riêng cho SXKD chịu thuế, đủ điều kiện khấu trừ | 4. Không phải kê khai, tính nộp.
   * Loại thuế không thuộc nhóm nào (không kê khai ở bảng thuế ra) vẫn hiện ở đầu báo cáo, không cộng vào dòng tổng nhóm.
   * Thuế vào: các dòng cùng số hoá đơn, cùng người bán, cùng ngày, cùng thuế suất được gộp thành một dòng.
   * Thứ tự trong nhóm: ngày chứng từ, số hoá đơn, mã phiếu.
   */
  async salesInvoices(auth: AuthContext, q: { from: string; to: string; branchCodes?: string[]; direction?: 'output' | 'input' }) {
    const { branchIds } = await resolveScope(auth, q.branchCodes);
    const input = q.direction === 'input';
    const rows = await reportRepository.salesInvoiceLines(db, { tenantId: auth.tenantId, from: q.from, to: q.to, branchIds, direction: q.direction });
    const OUTPUT_GROUPS: Record<string, [string, string]> = {
      KCT: ['R-K', '1. Hàng hoá, dịch vụ không chịu thuế GTGT'],
      '0': ['R00', '2. Thuế suất 0%'],
      '5': ['R05', '3. Thuế suất 5%'],
      '8': ['R10', '4. Thuế suất 10%'],
      '10': ['R10', '4. Thuế suất 10%'],
    };
    const INPUT_GROUPS: Record<string, [string, string]> = {
      KCT: ['V01', '1. Hàng hoá, dịch vụ dùng riêng cho SXKD chịu thuế GTGT đủ điều kiện khấu trừ thuế'],
      '0': ['V01', '1. Hàng hoá, dịch vụ dùng riêng cho SXKD chịu thuế GTGT đủ điều kiện khấu trừ thuế'],
      '5': ['V01', '1. Hàng hoá, dịch vụ dùng riêng cho SXKD chịu thuế GTGT đủ điều kiện khấu trừ thuế'],
      '8': ['V01', '1. Hàng hoá, dịch vụ dùng riêng cho SXKD chịu thuế GTGT đủ điều kiện khấu trừ thuế'],
      '10': ['V01', '1. Hàng hoá, dịch vụ dùng riêng cho SXKD chịu thuế GTGT đủ điều kiện khấu trừ thuế'],
      KKK: ['V05', '4. Hàng hoá, dịch vụ không phải kê khai, tính nộp thuế GTGT'],
    };
    const map = input ? INPUT_GROUPS : OUTPUT_GROUPS;
    const groups = new Map<string, { group: string; label: string; rows: TaxReportRow[]; amount: number; tax: number; counted: boolean }>();
    const merged = new Map<string, TaxReportRow>();
    for (const r of rows) {
      const [group, label] = map[r.report_group] ?? ['', ''];
      const g = groups.get(group) ?? { group, label, rows: [], amount: 0, tax: 0, counted: group !== '' };
      groups.set(group, g);
      const row: TaxReportRow = {
        invoiceForm: r.invoice_form, invoiceSerial: r.invoice_serial, invoiceNo: r.invoice_no, invoiceDate: r.invoice_date,
        docNo: r.doc_no, docDate: r.doc_date, docType: r.doc_type, buyerName: r.buyer_name, buyerTaxCode: r.buyer_tax_code,
        partnerCode: r.partner_code ?? '', partnerName: r.partner_name ?? '', branchCode: r.branch_code,
        taxRate: toNumber(r.tax_rate), amount: toNumber(r.amount), tax: toNumber(r.tax), sourceDocumentId: r.event_id,
      };
      // Tiền hàng và tiền thuế trái dấu nhau thì đổi dấu tiền hàng.
      if (row.amount * row.tax < 0) row.amount = -row.amount;
      if (input) {
        const key = [group, row.docDate, row.invoiceDate, row.invoiceNo, row.branchCode, row.buyerTaxCode || row.buyerName, row.taxRate, row.invoiceForm, row.invoiceSerial].join('|');
        const prev = merged.get(key);
        if (prev) {
          prev.amount = fromCents(toCents(prev.amount) + toCents(row.amount));
          prev.tax = fromCents(toCents(prev.tax) + toCents(row.tax));
          if (row.docNo > prev.docNo) prev.docNo = row.docNo;
          continue;
        }
        merged.set(key, row);
      }
      g.rows.push(row);
    }
    for (const g of groups.values()) {
      g.amount = fromCents(g.rows.reduce((s, r) => s + toCents(r.amount), 0));
      g.tax = fromCents(g.rows.reduce((s, r) => s + toCents(r.tax), 0));
    }
    // Nhóm trống (loại thuế không thuộc nhóm nào) đứng đầu, rồi theo mã nhóm.
    const list = [...groups.values()].sort((a, b) => a.group.localeCompare(b.group));
    const counted = list.filter((g) => g.counted);
    return {
      groups: list,
      totals: {
        amount: fromCents(counted.reduce((s, g) => s + toCents(g.amount), 0)),
        tax: fromCents(counted.reduce((s, g) => s + toCents(g.tax), 0)),
        invoices: new Set(rows.map((r) => r.tax_invoice_id)).size,
      },
    };
  },
};

/** Số dư công nợ theo đối tượng. */
export const partnerBalanceReport = {
  /**
   * Sổ tổng hợp công nợ phát sinh theo đối tượng.
   *   account   một tài khoản (gồm tài khoản con); bỏ trống = mọi tài khoản theo dõi đối tượng
   *   byBranch  tách thêm theo chi nhánh
   * Mỗi (tài khoản, đối tượng[, chi nhánh]) một dòng: dư đầu, phát sinh, dư cuối; dư Nợ / dư Có của từng
   * đối tượng bù trừ thành một bên, không bù trừ giữa các đối tượng. Kèm dòng cộng theo tài khoản.
   */
  async partnerBalances(auth: AuthContext, q: { account?: string; from: string; to: string; branchCodes?: string[]; hideZero?: boolean; byBranch?: boolean }) {
    const { branchIds } = await resolveScope(auth, q.branchCodes);
    const accounts = await accountRepository.mapByCode(db, auth.tenantId);
    const tracked = q.account ? undefined : [...accounts.values()].filter((a) => tracksPartner(a)).map((a) => a.code);
    const raw = await reportRepository.balances(db, { tenantId: auth.tenantId, from: q.from, to: q.to, branchIds, accountPrefix: q.account || undefined, accountCodes: tracked, byBranch: q.byBranch });

    // Một tài khoản: gộp các tài khoản con lại (như trước); mọi tài khoản: giữ từng tài khoản.
    const keyOf = (r: BalanceRow) => `${q.account ? q.account : r.account_code}|${r.partner_id}|${r.branch_id ?? ''}`;
    const byKey = new Map<string, { account: string; partnerId: string; branchId: string; opening: number; d: number; c: number }>();
    for (const r of raw) {
      const k = keyOf(r);
      const cur = byKey.get(k) ?? { account: q.account ? q.account : r.account_code, partnerId: r.partner_id, branchId: r.branch_id ?? '', opening: 0, d: 0, c: 0 };
      cur.opening += toCents(toNumber(r.opening));
      cur.d += toCents(toNumber(r.debit));
      cur.c += toCents(toNumber(r.credit));
      byKey.set(k, cur);
    }
    const ids = [...new Set([...byKey.values()].map((v) => v.partnerId).filter((id) => id !== NO_PARTNER))];
    const partners = ids.length
      ? await db.selectFrom('partners as p').leftJoin('partner_groups as g', (j) => j.onRef('g.tenant_id', '=', 'p.tenant_id').onRef('g.code', '=', 'p.group_code'))
          .select(['p.id', 'p.code', 'p.name', 'p.tax_code', 'p.group_code', 'g.name as group_name']).where('p.tenant_id', '=', auth.tenantId).where('p.id', 'in', ids).execute()
      : [];
    const info = new Map(partners.map((p) => [p.id, p]));
    const branchRows = q.byBranch ? await db.selectFrom('branches').select(['id', 'code']).where('tenant_id', '=', auth.tenantId).execute() : [];
    const branchCode = new Map(branchRows.map((b) => [b.id, b.code]));

    const totals = zero();
    const perAccount = new Map<string, Cents>();
    const rows = [...byKey.values()]
      .map((v) => {
        const [od, oc] = split(v.opening);
        const [cd, cc] = split(v.opening + v.d - v.c);
        const p = info.get(v.partnerId);
        return { v, cents: { od, oc, d: v.d, c: v.c, cd, cc }, partnerCode: p?.code ?? '', partnerName: p?.name ?? '(không theo dõi đối tượng)', taxCode: p?.tax_code ?? '', groupCode: p?.group_code ?? '', groupName: p?.group_name ?? '' };
      })
      .filter((r) => !q.hideZero || r.cents.cd || r.cents.cc)
      .filter((r) => r.cents.od || r.cents.oc || r.cents.d || r.cents.c)
      .sort((a, b) => a.v.account.localeCompare(b.v.account) || a.partnerCode.localeCompare(b.partnerCode) || a.v.branchId.localeCompare(b.v.branchId))
      .map((r) => {
        add(totals, r.cents);
        const acc = perAccount.get(r.v.account) ?? zero();
        add(acc, r.cents);
        perAccount.set(r.v.account, acc);
        return {
          accountCode: r.v.account,
          branchCode: r.v.branchId ? branchCode.get(r.v.branchId) ?? '' : '',
          partnerCode: r.partnerCode,
          partnerName: r.partnerName,
          taxCode: r.taxCode,
          groupCode: r.groupCode,
          groupName: r.groupName,
          openingDebit: fromCents(r.cents.od),
          openingCredit: fromCents(r.cents.oc),
          debit: fromCents(r.cents.d),
          credit: fromCents(r.cents.c),
          closingDebit: fromCents(r.cents.cd),
          closingCredit: fromCents(r.cents.cc),
        };
      });
    const out = (c: Cents) => ({ openingDebit: fromCents(c.od), openingCredit: fromCents(c.oc), debit: fromCents(c.d), credit: fromCents(c.c), closingDebit: fromCents(c.cd), closingCredit: fromCents(c.cc) });
    return {
      account: q.account ?? '',
      rows,
      accounts: [...perAccount.entries()].map(([code, c]) => ({ accountCode: code, accountName: accounts.get(code)?.name ?? '', ...out(c) })),
      totals: out(totals),
    };
  },
};
