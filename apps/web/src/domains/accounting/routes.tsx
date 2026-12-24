/**
 * Màn hình của phân hệ Kế toán. Đường dẫn là duy nhất trong cả phần mềm: menu phân hệ khác trỏ tới cũng mở đúng màn này.
 * Thêm màn: một dòng lazyPage + một <Route> ở đây, mục menu ở menu.ts cùng thư mục.
 */
import { Route } from 'react-router-dom';
import { lazyPage } from '@/lib/lazyPage';

const ClosingPage = lazyPage(() => import('./closing/ClosingPage'), 'ClosingPage');
const DashboardPage = lazyPage(() => import('./dashboard/DashboardPage'), 'DashboardPage');
const DebtConfirmationPage = lazyPage(() => import('./debts/DebtConfirmationPage'), 'DebtConfirmationPage');
const DebtItemsPage = lazyPage(() => import('./debts/DebtItemsPage'), 'DebtItemsPage');
const DebtVouchersPage = lazyPage(() => import('./debts/DebtVouchersPage'), 'DebtVouchersPage');
const ReferenceDocsPage = lazyPage(() => import('./debts/ReferenceDocsPage'), 'ReferenceDocsPage');
const OpeningBalancesPage = lazyPage(() => import('./opening/OpeningBalancesPage'), 'OpeningBalancesPage');
const PeriodsPage = lazyPage(() => import('./periods/PeriodsPage'), 'PeriodsPage');
const CashPlanPage = lazyPage(() => import('./planning/PlanningPages'), 'CashPlanPage');
const CostNormPage = lazyPage(() => import('./planning/PlanningPages'), 'CostNormPage');
const AccountLedgerPage = lazyPage(() => import('./reports/AccountLedgerPage'), 'AccountLedgerPage');
const AgingDuePage = lazyPage(() => import('./reports/AgingDuePage'), 'AgingDuePage');
const BalanceSheetPage = lazyPage(() => import('./reports/BalanceSheetPage'), 'BalanceSheetPage');
const ChecksPage = lazyPage(() => import('./reports/ControlPages'), 'ChecksPage');
const ContractProfitPage = lazyPage(() => import('./reports/ControlPages'), 'ContractProfitPage');
const ExpensePage = lazyPage(() => import('./reports/ControlPages'), 'ExpensePage');
const DebtByTermPage = lazyPage(() => import('./reports/DebtByTermPage'), 'DebtByTermPage');
const DebtByEmployeePage = lazyPage(() => import('./reports/DebtPages'), 'DebtByEmployeePage');
const DebtByItemPage = lazyPage(() => import('./reports/DebtPages'), 'DebtByItemPage');
const CashByItemPage = lazyPage(() => import('./reports/DimensionReportPages'), 'CashByItemPage');
const DimensionSummaryPage = lazyPage(() => import('./reports/DimensionReportPages'), 'DimensionSummaryPage');
const ExpenseDetailPage = lazyPage(() => import('./reports/DimensionReportPages'), 'ExpenseDetailPage');
const ExpenseItemBranchPage = lazyPage(() => import('./reports/DimensionReportPages'), 'ExpenseItemBranchPage');
const IncomeStatementPage = lazyPage(() => import('./reports/IncomeStatementPage'), 'IncomeStatementPage');
const JournalPage = lazyPage(() => import('./reports/JournalPage'), 'JournalPage');
const CashFlowPage = lazyPage(() => import('./reports/JournalsPages'), 'CashFlowPage');
const CashJournalPage = lazyPage(() => import('./reports/JournalsPages'), 'CashJournalPage');
const PurchaseJournalPage = lazyPage(() => import('./reports/JournalsPages'), 'PurchaseJournalPage');
const SalesJournalPage = lazyPage(() => import('./reports/JournalsPages'), 'SalesJournalPage');
const VoucherListingPage = lazyPage(() => import('./reports/JournalsPages'), 'VoucherListingPage');
const PartnerBalancesPage = lazyPage(() => import('./reports/PartnerBalancesPage'), 'PartnerBalancesPage');
const CashBalancesPage = lazyPage(() => import('./reports/SummaryPages'), 'CashBalancesPage');
const PostingSummaryPage = lazyPage(() => import('./reports/SummaryPages'), 'PostingSummaryPage');
const TaxSummaryPage = lazyPage(() => import('./reports/SummaryPages'), 'TaxSummaryPage');
const TrialBalancePage = lazyPage(() => import('./reports/TrialBalancePage'), 'TrialBalancePage');
const RequirementsPage = lazyPage(() => import('./requirements/RequirementsPage'), 'RequirementsPage');

export const accountingRoutes = (
  <>
    <Route path="/dashboard" element={<DashboardPage />} />
    <Route path="reports/trial-balance" element={<TrialBalancePage />} />
    <Route path="reports/account-ledger" element={<AccountLedgerPage key="detail" />} />
    <Route path="reports/debts" element={<PartnerBalancesPage key="acc38" />} />
    <Route path="reports/debt-by-employee" element={<DebtByEmployeePage />} />
    <Route path="reports/debt-by-item" element={<DebtByItemPage />} />
    <Route path="reports/internal-debts" element={<PartnerBalancesPage key="acc61" preset={{ account: '1368', title: 'Báo cáo công nợ nội bộ', code: 'ACC61', subtitle: 'Phải thu, phải trả nội bộ giữa các chi nhánh theo từng chi nhánh đối ứng (1368; đổi tài khoản sang 3368 để xem phải trả)' }} />} />
    <Route path="reports/general-journal" element={<JournalPage />} />
    <Route path="reports/cash-flow" element={<CashFlowPage />} />
    <Route path="reports/document-listing" element={<VoucherListingPage />} />
    <Route path="cash/cash-detail" element={<AccountLedgerPage key="cash-detail" preset={{ account: '111', title: 'Sổ kế toán chi tiết quỹ tiền mặt', code: 'ACC76', helpKey: 'cash-book', kind: 'detail' }} />} />
    <Route path="cash/cash-receipt-journal" element={<CashJournalPage key="in" direction="in" />} />
    <Route path="cash/cash-payment-journal" element={<CashJournalPage key="out" direction="out" />} />
    <Route path="debts/sales-journal" element={<SalesJournalPage />} />
    <Route path="reports/purchase-journal" element={<PurchaseJournalPage />} />
    <Route path="operations/account-balances" element={<OpeningBalancesPage />} />
    <Route path="operations/closing-entries" element={<ClosingPage />} />
    <Route path="reports/income-statement" element={<IncomeStatementPage />} />
    <Route path="reports/balance-sheet" element={<BalanceSheetPage />} />
    <Route path="reports/document-summary" element={<PostingSummaryPage />} />
    <Route path="cash/cash-balances" element={<CashBalancesPage />} />
    <Route path="tax/summary" element={<TaxSummaryPage />} />
    <Route path="reports/expenses-by-cost-item" element={<ExpensePage />} />
    <Route path="reports/contract-profit" element={<ContractProfitPage key="sum" detail={false} />} />
    <Route path="reports/contract-profit-detail" element={<ContractProfitPage key="detail" detail />} />
    <Route path="reports/debt-aging" element={<AgingDuePage key="acc67" preset={{ code: 'ACC67', title: 'Công nợ theo tuổi nợ trước và quá hạn', subtitle: 'Số còn nợ của từng đối tượng chia theo số ngày còn tới hạn và số ngày đã quá hạn thanh toán', kind: 3 }} />} />
    <Route path="reports/debt-aging-in-term" element={<AgingDuePage key="acc67a" preset={{ code: 'ACC67A', title: 'Công nợ theo tuổi nợ trước hạn', subtitle: 'Số còn nợ chưa tới hạn thanh toán, chia theo số ngày còn tới hạn', kind: 1 }} />} />
    <Route path="reports/debt-aging-overdue" element={<AgingDuePage key="acc67b" preset={{ code: 'ACC67B', title: 'Công nợ theo tuổi nợ quá hạn', subtitle: 'Số còn nợ đã quá hạn thanh toán, chia theo số ngày quá hạn', kind: 2 }} />} />
    <Route path="reports/debt-by-term" element={<DebtByTermPage />} />
    <Route path="reports/document-checks" element={<ChecksPage />} />
    <Route path="reports/general-ledger" element={<AccountLedgerPage key="general-ledger" preset={{ account: '111', title: 'Sổ cái', code: 'ACC88', helpKey: 'general-ledger', kind: 'ledger' }} />} />
    <Route path="reports/internal-debt-detail" element={<AccountLedgerPage key="acc62" preset={{ account: '1368', title: 'BCCN nội bộ chi tiết', code: 'ACC62', helpKey: 'debt-ledger', kind: 'partner' }} />} />
    <Route path="reports/settlement-detail" element={<AccountLedgerPage key="acc81" preset={{ account: '331', title: 'Sổ chi tiết thanh toán với người bán', code: 'ACC81', helpKey: 'debt-ledger', kind: 'partner' }} />} />
    <Route path="reports/loans" element={<AccountLedgerPage key="acc87" preset={{ account: '341', title: 'Sổ chi tiết tiền vay', code: 'ACC87', helpKey: 'debt-ledger', kind: 'partner' }} />} />
    <Route path="reports/capital-sources" element={<AccountLedgerPage key="acc86" preset={{ account: '411', title: 'Sổ theo dõi chi tiết nguồn vốn chủ sở hữu', code: 'ACC86', helpKey: 'account-ledger', kind: 'detail' }} />} />
    <Route path="reports/debt-ledger" element={<AccountLedgerPage key="debts" preset={{ account: '131', title: 'Sổ chi tiết công nợ', code: 'ACC40', helpKey: 'debt-ledger', kind: 'partner' }} />} />
    <Route path="cash/cash-book" element={<AccountLedgerPage key="111" preset={{ account: '111', title: 'Sổ quỹ tiền mặt', code: 'ACC55', helpKey: 'cash-book', kind: 'cash' }} />} />
    <Route path="cash/bank-deposits" element={<AccountLedgerPage key="112" preset={{ account: '112', title: 'Tiền gửi ngân hàng', code: 'ACC56', helpKey: 'cash-book', kind: 'cash' }} />} />
    <Route path="debts/debt-items" element={<DebtItemsPage />} />
    <Route path="debts/receivables" element={<DebtVouchersPage key="ar" mode="ar" />} />
    <Route path="debts/payables" element={<DebtVouchersPage key="ap" mode="ap" />} />
    <Route path="debts/deposits" element={<DebtVouchersPage key="deposit" mode="deposit" />} />
    <Route path="debts/source-documents" element={<ReferenceDocsPage />} />
    <Route path="debts/reconcile" element={<DebtConfirmationPage />} />
    <Route path="planning/cash-flow-plan" element={<CashPlanPage />} />
    <Route path="reports/expense-detail-by-cost-item" element={<ExpenseDetailPage />} />
    <Route path="reports/employee-contract-department-summary" element={<DimensionSummaryPage />} />
    <Route path="cash/cash-payments-by-cost-item" element={<CashByItemPage />} />
    <Route path="reports/expense-item-by-branch" element={<ExpenseItemBranchPage />} />
    <Route path="planning/cost-norms" element={<CostNormPage />} />
    <Route path="requirements/accounting-finance" element={<RequirementsPage />} />
    <Route path="configuration/accounting-periods" element={<PeriodsPage />} />
  </>
);
