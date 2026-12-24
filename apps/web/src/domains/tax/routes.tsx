/**
 * Màn hình của phân hệ Thuế. Đường dẫn là duy nhất trong cả phần mềm: menu phân hệ khác trỏ tới cũng mở đúng màn này.
 * Thêm màn: một dòng lazyPage + một <Route> ở đây, mục menu ở menu.ts cùng thư mục.
 */
import { Route } from 'react-router-dom';
import { lazyPage } from '@/lib/lazyPage';

const LongTermPage = lazyPage(() => import('./statements/StatementPages'), 'LongTermPage');
const NotesPage = lazyPage(() => import('./statements/StatementPages'), 'NotesPage');
const VatReturnPage = lazyPage(() => import('./statements/StatementPages'), 'VatReturnPage');
const AuthorityInvoicesPage = lazyPage(() => import('./tax/AuthorityInvoicesPage'), 'AuthorityInvoicesPage');
const CitReturnPage = lazyPage(() => import('./tax/CitReturnPage'), 'CitReturnPage');
const InvoiceRisksPage = lazyPage(() => import('./tax/InvoiceRisksPage'), 'InvoiceRisksPage');
const SalesInvoicesPage = lazyPage(() => import('./tax/SalesInvoicesPage'), 'SalesInvoicesPage');
const TaxInfoPage = lazyPage(() => import('./tax/TaxInfoPage'), 'TaxInfoPage');
const TaxpayerPage = lazyPage(() => import('./tax/TaxpayerPage'), 'TaxpayerPage');

export const taxRoutes = (
  <>
    <Route path="tax/info-completion" element={<TaxInfoPage />} />
    <Route path="tax/cit-return" element={<CitReturnPage />} />
    <Route path="tax/taxpayer" element={<TaxpayerPage />} />
    <Route path="tax/tax-authority-invoices" element={<AuthorityInvoicesPage />} />
    <Route path="tax/risky-invoices" element={<InvoiceRisksPage />} />
    <Route path="tax/vat-return" element={<VatReturnPage />} />
    <Route path="reports/notes" element={<NotesPage />} />
    <Route path="reports/long-term-classification" element={<LongTermPage />} />
    <Route path="tax/input-vat-listing" element={<SalesInvoicesPage key="input" direction="input" />} />
    <Route path="tax/output-vat-listing" element={<SalesInvoicesPage key="output" />} />
  </>
);
