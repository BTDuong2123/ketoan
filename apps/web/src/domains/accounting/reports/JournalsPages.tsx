/**
 * Các sổ nhật ký và bảng kê đọc thẳng sổ cái:
 *   CashJournalPage     Sổ nhật ký thu tiền (ACC72) / chi tiền (ACC73), mẫu S03a1
 *   SalesJournalPage    Sổ nhật ký bán hàng (ACC84)
 *   PurchaseJournalPage Sổ nhật ký mua hàng (ACC77)
 *   VoucherListingPage  Bảng kê chi tiết chứng từ (ACC60)
 *   CashFlowPage        Báo cáo lưu chuyển tiền tệ (ACC13)
 */
import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { DOC_TYPE_LABELS, DOC_TYPE_LIST, type DocType } from '@ketoan/contracts';
import { api, errorText, ALL_ROWS } from '@/lib/api';
import { defaultFrom, defaultTo, periodFrom } from '@/lib/format';
import { PageHeader } from '@/components/PageHeader';
import { FilterLayout } from '@/components/ReportPanel';
import { BranchSelect, DateRange } from '@/components/filters';
import { Empty, ErrorBox, Loading, Money, Alert, Card, Field } from '@/components/ui';
import { EntryOpen } from '../../../features/ledger/EntriesPage';
import { DataGrid } from '@/components/DataGrid';
import { AccountPicker } from '@/components/pickers';
import { PrintButton } from '@/components/print';
import { CASH_FLOW_TEMPLATES, LISTING_TEMPLATES } from './print-templates/journalListing';

export { CashJournalPage } from './CashJournalPage';
export { SalesJournalPage } from './SalesJournalPage';
export { PurchaseJournalPage } from './PurchaseJournalPage';

const TYPES: DocType[] = DOC_TYPE_LIST;
const typeLabel = (t: string) => DOC_TYPE_LABELS[t as DocType] ?? t;

/* ------------------------------------------------------------------ ACC60 */
interface ListingRow { entryId: string; postingDate: string; docNo: string; docType: string; invoiceNo: string | null; description: string; debitAccount: string; creditAccount: string; amount: number; debitPartner: string; creditPartner: string; costItem: string; department: string; contract: string; branchCode: string; reasonCode: string }

export function VoucherListingPage() {
  const [f, setF] = useState({ from: defaultFrom(), to: defaultTo(), branchCodes: '', account: '', docType: '', page: 1 });
  const [account, setAccount] = useState('');
  const [entryId, setEntryId] = useState<string | null>(null);
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p, page: p.page ?? 1 }));
  const q = useQuery({ queryKey: ['voucher-listing', f], queryFn: () => api.getPage<{ rows: ListingRow[]; total: number; amount: number }>('/api/v1/reports/voucher-listing', { ...f, pageSize: ALL_ROWS }), placeholderData: keepPreviousData });
  const d = q.data?.data;
  return (
    <>
      <PageHeader title="Bảng kê chi tiết chứng từ" code="ACC60" subtitle="Mỗi cặp Nợ / Có một dòng: tài khoản, số tiền, đối tượng từng bên, khoản mục, bộ phận" helpKey="document-listing" />
      <FilterLayout
        print={<PrintButton screen="ACC60" templates={LISTING_TEMPLATES} disabled={!d} getDocs={() => (d ? [{ ...f, rows: d.rows }] : [])} />}
        filters={
          <>
            <form className="report-form" onSubmit={(e) => { e.preventDefault(); set({ account: account.trim() }); }}>
              <DateRange from={f.from} to={f.to} onChange={(from, to) => set({ from, to })} />
              <BranchSelect value={f.branchCodes} onChange={(branchCodes) => set({ branchCodes })} />
              <Field label="Tài khoản (Nợ hoặc Có)"><AccountPicker className="input w-md" value={account} onChange={(v) => { setAccount(v); set({ account: v }); }} placeholder="Tất cả" /></Field>
              <Field label="Loại chứng từ">
                                    <select className="select input w-md" value={f.docType} onChange={(e) => set({ docType: e.target.value })}>
                                      <option value="">Tất cả</option>
                                      {TYPES.map((t) => <option key={t} value={t}>{typeLabel(t)}</option>)}
                                    </select>
                                  </Field>
            </form>
          </>
        }
      >
        <Card>
                        <ErrorBox error={q.error ? errorText(q.error) : null} />
                        {q.isLoading ? <Loading /> : !d || d.rows.length === 0 ? <Empty text="Không có chứng từ nào trong khoảng này" /> : (
                          <>
                            <DataGrid
                              storageKey="acc60"
                              rows={d.rows}
                              rowKey={(r, i) => `${r.entryId}-${i}`}
                              onRowClick={(r) => setEntryId(r.entryId)}
                              note={`Tổng cả kỳ: ${d.total.toLocaleString('vi-VN')} dòng`}
                              columns={[
                                { key: 'postingDate', header: 'Ngày', type: 'date' },
                                { key: 'docNo', header: 'Số chứng từ', type: 'code' },
                                { key: 'docType', header: 'Loại', value: (r) => typeLabel(r.docType) },
                                { key: 'description', header: 'Diễn giải' },
                                { key: 'debitAccount', header: 'TK Nợ', type: 'code' },
                                { key: 'creditAccount', header: 'TK Có', type: 'code' },
                                { key: 'amount', header: 'Số tiền', type: 'money', sum: true, showZero: true },
                                { key: 'debitPartner', header: 'Đối tượng Nợ', type: 'code' },
                                { key: 'creditPartner', header: 'Đối tượng Có', type: 'code' },
                                { key: 'costItem', header: 'Khoản mục', type: 'code' },
                                { key: 'department', header: 'Bộ phận', type: 'code' },
                                { key: 'contract', header: 'Hợp đồng', type: 'code', hidden: true },
                                { key: 'reasonCode', header: 'Lý do', type: 'code', hidden: true },
                                { key: 'branchCode', header: 'Chi nhánh', type: 'code' },
                              ]}
                            />
                          </>
                        )}
                      </Card>
      </FilterLayout>
      {entryId && <EntryOpen id={entryId} onClose={() => setEntryId(null)} />}
    </>
  );
}

/* ------------------------------------------------------------------ ACC13 */
interface CashFlowData { rows: { code: string; name: string; bold: boolean; value: number | null }[]; check: { closing: number; actualClosing: number; difference: number }; guessedAmount: number }

export function CashFlowPage() {
  const [f, setF] = useState({ from: periodFrom(), to: defaultTo(), branchCodes: '' });
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const q = useQuery({ queryKey: ['cash-flow', f], queryFn: () => api.get<CashFlowData>('/api/v1/reports/cash-flow', f) });
  const d = q.data;
  return (
    <>
      <PageHeader title="Báo cáo lưu chuyển tiền tệ" code="ACC13" subtitle="Mẫu B03-DN, phương pháp trực tiếp — tiền và tương đương tiền (TK 111, 112, 113)" helpKey="cash-flow" />
      <FilterLayout
        print={<PrintButton screen="ACC13" templates={CASH_FLOW_TEMPLATES} disabled={!d} getDocs={() => (d ? [{ ...f, rows: d.rows }] : [])} />}
        filters={
          <>
            <DateRange from={f.from} to={f.to} onChange={(from, to) => set({ from, to })} />
            <BranchSelect value={f.branchCodes} onChange={(branchCodes) => set({ branchCodes })} />
          </>
        }
      >
        <Card>
                        <ErrorBox error={q.error ? errorText(q.error) : null} />
                        {q.isLoading ? <Loading /> : !d ? <Empty /> : (
                          <>
                            {d.check.difference !== 0 && <Alert tone="bad" style={{ margin: 12 }}>Tiền cuối kỳ theo báo cáo lệch <Money value={d.check.difference} blankZero={false} /> so với số dư tài khoản tiền (<Money value={d.check.actualClosing} blankZero={false} />). Kiểm tra các dòng tiền chưa gán đúng chỉ tiêu.</Alert>}
                            {d.guessedAmount !== 0 && <Alert style={{ margin: 12 }}>Có <Money value={d.guessedAmount} blankZero={false} /> dòng tiền chưa gán mã chỉ tiêu (trên phiếu hoặc trên lý do); phần mềm tự xếp theo tài khoản đối ứng.</Alert>}
                            <DataGrid
                              storageKey="acc13"
                              rows={d.rows}
                              rowKey={(r, i) => `${r.code}-${i}`}
                              footerLabel={false}
                              rowClassName={(r) => (r.bold ? 'bold' : '')}
                              columns={[
                                { key: 'name', header: 'Chỉ tiêu', noSort: true, render: (r) => <span style={{ paddingLeft: r.bold ? 0 : 16 }}>{r.name}</span> },
                                { key: 'code', header: 'Mã số', type: 'code', noSort: true },
                                { key: 'value', header: 'Kỳ này', type: 'money', noSort: true, render: (r) => (r.value === null ? '' : <Money value={r.value} bold={r.bold} />) },
                              ]}
                            />
                          </>
                        )}
                      </Card>
      </FilterLayout>
    </>
  );
}
