/**
 * Tính báo cáo từ số liệu repository.
 *
 * Quy tắc chung (giống sổ sách kế toán Việt Nam):
 *  - Số dư cuối một nhóm = Dư Nợ đầu + PS Nợ − Dư Có đầu − PS Có; dương → dư Nợ, âm → dư Có.
 *  - Tài khoản theo dõi đối tượng hoặc lưỡng tính: tính số dư TỪNG đối tượng rồi cộng
 *    (dư Nợ, dư Có tách riêng, không bù trừ giữa các đối tượng).
 *  - Tài khoản mẹ = tổng các tài khoản con (cuộn theo parent_code).
 */
import { fromCents, toCents } from '@ketoan/contracts';
import { db, toNumber } from '../../db/client.js';
import type { AuthContext } from '../../core/auth.js';
import { reportRepository } from './report.repository.js';
import { incomeStatement } from './income-statement.js';
import { balanceSheet } from './balance-sheet.js';
import { assetService } from '../assets/asset.service.js';
import { cashBalances, postingSummary, taxSummary, type PostingSummaryGroup } from './extra-reports.js';
import { cashFlow, cashJournal, purchaseJournal, salesJournal, voucherListing } from './journals.js';
import { aging, documentChecks, expenseByDimension, profitByContract, type ExpenseGroup, agingByDue, debtByTerm } from './control-reports.js';
import { debtByEmployee, debtByItem } from './debt-reports.js';
import { resolveScope } from './report-common.js';
import { trialBalanceReport } from './trial-balance.js';
import { accountLedgerReport, journalReport } from './account-ledger.js';
import { salesInvoiceReport, partnerBalanceReport } from './partner-reports.js';

export { salesInvoiceReport, partnerBalanceReport, type TaxReportRow } from './partner-reports.js';
export { trialBalanceReport, type TrialBalanceRow } from './trial-balance.js';
export { resolveScope } from './report-common.js';
export { cashColumnOf, accountLedgerReport, journalReport } from './account-ledger.js';

/** Các báo cáo nằm ở file riêng: gom về một chỗ gọi, tự mở phạm vi dữ liệu. */
export const reportFacade = {
  /** Báo cáo kết quả hoạt động kinh doanh (B02-DN): kỳ này và cùng kỳ năm trước. */
  async incomeStatement(auth: AuthContext, q: { from: string; to: string; branchCodes?: string[] }) {
    const { branchIds } = await resolveScope(auth, q.branchCodes);
    return incomeStatement({ tenantId: auth.tenantId, from: q.from, to: q.to, branchIds });
  },

  /** Báo cáo tình hình tài chính (B01-DN): số cuối kỳ (hết "đến ngày") và số đầu kỳ (trước "từ ngày"). */
  async balanceSheet(auth: AuthContext, q: { from: string; to: string; branchCodes?: string[] }) {
    const { branchIds } = await resolveScope(auth, q.branchCodes);
    return balanceSheet({ tenantId: auth.tenantId, from: q.from, to: q.to, branchIds, prepaidSplit: (date) => assetService.prepaidSplit(db, auth.tenantId, date) });
  },

  /** Bảng tổng hợp thuế GTGT theo chi nhánh. */
  async taxSummary(auth: AuthContext, q: { from: string; to: string; branchCodes?: string[] }) {
    const { branchIds } = await resolveScope(auth, q.branchCodes);
    return taxSummary({ tenantId: auth.tenantId, from: q.from, to: q.to, branchIds });
  },

  /** Bảng kê số dư tiền theo chi nhánh và tài khoản tiền. */
  async cashBalances(auth: AuthContext, q: { from: string; to: string; branchCodes?: string[]; accounts?: string[] }) {
    const { branchIds } = await resolveScope(auth, q.branchCodes);
    return cashBalances({ tenantId: auth.tenantId, from: q.from, to: q.to, branchIds, prefixes: q.accounts?.length ? q.accounts : ['111', '112', '113'] });
  },

  /** Bảng tổng hợp chứng từ theo cặp tài khoản Nợ / Có. */
  async postingSummary(auth: AuthContext, q: { from: string; to: string; branchCodes?: string[]; docType?: string; groups?: PostingSummaryGroup[] }) {
    const { branchIds } = await resolveScope(auth, q.branchCodes);
    return postingSummary({ tenantId: auth.tenantId, from: q.from, to: q.to, branchIds, docType: q.docType || undefined, groups: q.groups ?? [] });
  },

  /** Sổ nhật ký thu tiền (direction=in) / chi tiền (direction=out), mẫu S03a1. */
  async cashJournal(auth: AuthContext, q: { from: string; to: string; branchCodes?: string[]; account: string; direction: 'in' | 'out'; columns?: string[] }) {
    const { branchIds } = await resolveScope(auth, q.branchCodes);
    return cashJournal({ tenantId: auth.tenantId, from: q.from, to: q.to, branchIds, accountPrefix: q.account, direction: q.direction, columns: q.columns ?? [] });
  },

  /** Sổ nhật ký bán hàng. */
  async purchaseJournal(auth: AuthContext, q: { from: string; to: string; branchCodes?: string[]; partnerCode?: string }) {
    const { branchIds } = await resolveScope(auth, q.branchCodes);
    return purchaseJournal({ tenantId: auth.tenantId, from: q.from, to: q.to, branchIds, partnerCode: q.partnerCode?.trim() || undefined });
  },

  async salesJournal(auth: AuthContext, q: { from: string; to: string; branchCodes?: string[]; partnerCode?: string; account?: string; productSkus?: string }) {
    const { branchIds } = await resolveScope(auth, q.branchCodes);
    const productSkus = q.productSkus?.split(',').map((s) => s.trim()).filter(Boolean);
    return salesJournal({ tenantId: auth.tenantId, from: q.from, to: q.to, branchIds, partnerCode: q.partnerCode?.trim() || undefined, account: q.account?.trim() || undefined, productSkus });
  },

  /** Bảng kê chi tiết chứng từ (mỗi cặp Nợ / Có một dòng). */
  async voucherListing(auth: AuthContext, q: { from: string; to: string; branchCodes?: string[]; account?: string; docType?: string; page: number; pageSize: number }) {
    const { branchIds } = await resolveScope(auth, q.branchCodes);
    return voucherListing({ tenantId: auth.tenantId, from: q.from, to: q.to, branchIds, accountPrefix: q.account?.trim() || undefined, docType: q.docType || undefined, page: q.page, pageSize: q.pageSize });
  },

  /** Báo cáo lưu chuyển tiền tệ (trực tiếp). */
  async cashFlow(auth: AuthContext, q: { from: string; to: string; branchCodes?: string[] }) {
    const { branchIds } = await resolveScope(auth, q.branchCodes);
    return cashFlow({ tenantId: auth.tenantId, from: q.from, to: q.to, branchIds });
  },

  /** Chi phí theo khoản mục, bộ phận, hợp đồng. */
  async expenseByDimension(auth: AuthContext, q: { from: string; to: string; branchCodes?: string[]; account: string; groupBy: ExpenseGroup[] }) {
    const { branchIds } = await resolveScope(auth, q.branchCodes);
    return expenseByDimension({ tenantId: auth.tenantId, from: q.from, to: q.to, branchIds, accountPrefix: q.account, groupBy: q.groupBy });
  },

  /** Lãi lỗ theo hợp đồng (ACC70 tổng hợp, ACC71 chi tiết theo tài khoản). */
  async profitByContract(auth: AuthContext, q: { from: string; to: string; branchCodes?: string[]; detail?: boolean; contract?: string }) {
    const { branchIds } = await resolveScope(auth, q.branchCodes);
    return profitByContract({ tenantId: auth.tenantId, from: q.from, to: q.to, branchIds, detail: Boolean(q.detail), contract: q.contract || undefined });
  },

  /** Công nợ theo nhân viên phụ trách (ACC48). */
  async debtByEmployee(auth: AuthContext, q: { from: string; to: string; branchCodes?: string[]; account: string; employee?: string }) {
    const { branchIds } = await resolveScope(auth, q.branchCodes);
    return debtByEmployee({ tenantId: auth.tenantId, from: q.from, to: q.to, branchIds, accountPrefix: q.account, employee: q.employee });
  },

  /** Công nợ theo mặt hàng (ACC68). */
  async debtByItem(auth: AuthContext, q: { from: string; to: string; branchCodes?: string[]; account: string; partnerCode?: string }) {
    const { branchIds } = await resolveScope(auth, q.branchCodes);
    return debtByItem({ tenantId: auth.tenantId, from: q.from, to: q.to, branchIds, accountPrefix: q.account, partnerCode: q.partnerCode });
  },

  /** Công nợ theo tuổi nợ tại một ngày. */
  async aging(auth: AuthContext, q: { asOf: string; account: string; step: number; branchCodes?: string[] }) {
    const { branchIds } = await resolveScope(auth, q.branchCodes);
    return aging({ tenantId: auth.tenantId, asOf: q.asOf, branchIds, accountPrefix: q.account, step: q.step });
  },

  /** Công nợ theo tuổi nợ tính theo hạn thanh toán của từng khoản (ACC67, ACC67A, ACC67B). */
  async agingByDue(auth: AuthContext, q: { asOf: string; account: string; step: number; branchCodes?: string[]; partnerCode?: string; groupCode?: string }) {
    const { branchIds } = await resolveScope(auth, q.branchCodes);
    return agingByDue({ tenantId: auth.tenantId, asOf: q.asOf, branchIds, accountPrefix: q.account, step: q.step, partnerCode: q.partnerCode || undefined, groupCode: q.groupCode || undefined });
  },

  /** Sổ công nợ theo hạn thanh toán (ACC39). */
  async debtByTerm(auth: AuthContext, q: { from: string; to: string; account: string; branchCodes?: string[]; partnerCode?: string; groupCode?: string }) {
    const { branchIds } = await resolveScope(auth, q.branchCodes);
    return debtByTerm({ tenantId: auth.tenantId, from: q.from, to: q.to, branchIds, accountPrefix: q.account, partnerCode: q.partnerCode || undefined, groupCode: q.groupCode || undefined });
  },

  /** Kiểm tra chứng từ, hoá đơn: các trường hợp dễ làm lệch số khi đối chiếu. */
  async documentChecks(auth: AuthContext, q: { from: string; to: string; branchCodes?: string[] }) {
    const { branchIds } = await resolveScope(auth, q.branchCodes);
    return documentChecks({ tenantId: auth.tenantId, from: q.from, to: q.to, branchIds });
  },

  /** Số liệu trang tổng quan. */
  async dashboard(auth: AuthContext, q: { from: string; to: string }) {
    const [daily, statuses] = await Promise.all([
      reportRepository.dailyRevenue(db, { tenantId: auth.tenantId, from: q.from, to: q.to }),
      db.selectFrom('accounting_events').select(['status', (eb) => eb.fn.countAll<string>().as('n')]).where('tenant_id', '=', auth.tenantId).groupBy('status').execute(),
    ]);
    const days = daily.map((d) => ({ day: d.day, revenue: toNumber(d.revenue), returns: toNumber(d.returns), tax: toNumber(d.tax), cashIn: toNumber(d.cash_in) }));
    const sum = (k: 'revenue' | 'returns' | 'tax' | 'cashIn') => fromCents(days.reduce((s, d) => s + toCents(d[k]), 0));
    return {
      days,
      totals: { revenue: sum('revenue'), returns: sum('returns'), tax: sum('tax'), cashIn: sum('cashIn') },
      documents: Object.fromEntries(statuses.map((s) => [s.status, Number(s.n)])),
    };
  },
};

export const reportService = { ...trialBalanceReport, ...accountLedgerReport, ...salesInvoiceReport, ...journalReport, ...partnerBalanceReport, ...reportFacade };
