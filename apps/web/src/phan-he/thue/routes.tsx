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

export const thueRoutes = (
  <>
    <Route path="thue/bo-sung-thong-tin" element={<TaxInfoPage />} />
    <Route path="thue/quyet-toan-tndn" element={<CitReturnPage />} />
    <Route path="thue/nguoi-nop-thue" element={<TaxpayerPage />} />
    <Route path="thue/hoa-don-co-quan-thue" element={<AuthorityInvoicesPage />} />
    <Route path="thue/hoa-don-rui-ro" element={<InvoiceRisksPage />} />
    <Route path="thue/to-khai-gtgt" element={<VatReturnPage />} />
    <Route path="bao-cao/thuyet-minh" element={<NotesPage />} />
    <Route path="bao-cao/phan-loai-dai-han" element={<LongTermPage />} />
    <Route path="thue/bang-ke-mua-vao" element={<SalesInvoicesPage key="input" direction="input" />} />
    <Route path="thue/bang-ke-ban-ra" element={<SalesInvoicesPage key="output" />} />
  </>
);
