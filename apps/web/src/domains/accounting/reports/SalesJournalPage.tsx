/** Nhật ký bán hàng. */
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, errorText } from '@/lib/api';
import { defaultFrom, defaultTo } from '@/lib/format';
import { PageHeader } from '@/components/PageHeader';
import { FilterLayout } from '@/components/ReportPanel';
import { BranchSelect, DateRange } from '@/components/filters';
import { Empty, ErrorBox, Loading, Money, Card, Field } from '@/components/ui';
import { EntryOpen } from '../../../features/ledger/EntriesPage';
import { DataGrid } from '@/components/DataGrid';
import { AccountPicker, PartnerPicker, ItemPicker } from '@/components/pickers';
import { PrintButton } from '@/components/print';
import { SALES_JOURNAL_TEMPLATES } from './print-templates/journalListing';

/* ------------------------------------------------------------------ ACC84 */
interface SalesCols { goods: number; finished: number; service: number; other: number; total: number }

interface SalesJournalRow extends SalesCols {
  entryId: string; postingDate: string; docDate: string; createdDate: string; invoiceDate: string | null; docNo: string; invoiceNo: string | null;
  description: string; partnerCode: string | null; partnerName: string | null; account: string; contraAccount: string; otherAccount: string; reasonCode: string;
}

interface SalesJournalData { branches: { branchCode: string; rows: SalesJournalRow[]; totals: SalesCols }[]; totals: SalesCols; documents: number }

function SalesCells({ v, bold }: { v: SalesCols; bold?: boolean }) {
  return <><td className="num"><Money value={v.total} bold={bold} /></td><td className="num"><Money value={v.goods} bold={bold} /></td><td className="num"><Money value={v.finished} bold={bold} /></td><td className="num"><Money value={v.service} bold={bold} /></td><td className="num"><Money value={v.other} bold={bold} /></td></>;
}

export function SalesJournalPage() {
  const [f, setF] = useState({ from: defaultFrom(), to: defaultTo(), branchCodes: '', partnerCode: '', account: '', productSkus: '' });
  const [partner, setPartner] = useState('');
  const [entryId, setEntryId] = useState<string | null>(null);
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const q = useQuery({ queryKey: ['sales-journal', f], queryFn: () => api.get<SalesJournalData>('/api/v1/reports/sales-journal', f) });
  const d = q.data;
  return (
    <>
      <PageHeader title="Sổ nhật ký bán hàng" code="ACC84" subtitle="Doanh thu bán hàng theo từng hoá đơn, chia cột hàng hoá / thành phẩm / dịch vụ" helpKey="sales-journal" />
      <FilterLayout
        print={<PrintButton screen="ACC84" templates={SALES_JOURNAL_TEMPLATES} disabled={!d} getDocs={() => (d ? [{ ...f, branches: d.branches.length, rows: d.branches.flatMap((b) => b.rows.map((r) => ({ ...r, branchCode: b.branchCode }))) }] : [])} />}
        filters={
          <>
            <form className="report-form" onSubmit={(e) => { e.preventDefault(); set({ partnerCode: partner.trim() }); }}>
              <DateRange from={f.from} to={f.to} onChange={(from, to) => set({ from, to })} />
              <BranchSelect value={f.branchCodes} onChange={(branchCodes) => set({ branchCodes })} />
              <Field label="Tài khoản"><AccountPicker className="input w-md" placeholder="TK doanh thu (5111…)" value={f.account} onChange={(account) => set({ account })} /></Field>
              <Field label="Mặt hàng"><ItemPicker className="input w-lg" placeholder="Tất cả" value={f.productSkus} onChange={(productSkus) => set({ productSkus })} /></Field>
              <Field label="Khách hàng"><PartnerPicker className="input w-lg" placeholder="Tất cả" value={partner} onChange={(v) => { setPartner(v); set({ partnerCode: v }); }} /></Field>
            </form>
          </>
        }
      >
        <Card>
                        <ErrorBox error={q.error ? errorText(q.error) : null} />
                        {q.isLoading ? <Loading /> : !d || d.documents === 0 ? <Empty text="Không có hoá đơn bán hàng trong khoảng này" /> : (
                          <DataGrid
                            storageKey="acc84"
                            rows={d.branches.flatMap((b) => [
                              ...b.rows.map((r) => ({ ...r, branchCode: b.branchCode, kind: 'data' as const })),
                              { ...b.totals, entryId: `sum-${b.branchCode}`, postingDate: '', docDate: '', createdDate: '', invoiceDate: null, docNo: '', invoiceNo: null, description: `Cộng chi nhánh ${b.branchCode}`, partnerCode: null, partnerName: null, account: '', contraAccount: '', otherAccount: '', reasonCode: '', branchCode: b.branchCode, kind: 'subtotal' as const },
                            ])}
                            rowKey={(r) => r.entryId}
                            rowKind={(r) => r.kind}
                            onRowClick={(r) => setEntryId(r.entryId)}
                            // Cột như phần mềm cũ (ACC84, mẫu S07-DN): ngày lập CT, số CT, ngày ghi sổ, ngày CT, ngày + số HĐ, diễn giải, khách, phải thu,
                            // ghi Có TK doanh thu (hàng hoá / thành phẩm / dịch vụ), số tiền + số hiệu TK khác; cuối cùng như phần mềm cũ: Tài khoản
                            // (TK doanh thu), TK đối ứng (TK phải thu), Lý do.
                            columns={[
                              { key: 'createdDate', header: 'Ngày lập chứng từ', type: 'date', hidden: true },
                              { key: 'postingDate', header: 'Ngày ghi sổ', type: 'date' },
                              { key: 'docNo', header: 'Số hiệu', type: 'code', band: 'Chứng từ' },
                              { key: 'docDate', header: 'Ngày, tháng', type: 'date', band: 'Chứng từ' },
                              { key: 'invoiceNo', header: 'Số', type: 'code', band: 'Hoá đơn' },
                              { key: 'invoiceDate', header: 'Ngày', type: 'date', band: 'Hoá đơn' },
                              { key: 'description', header: 'Diễn giải', value: (r) => r.description },
                              { key: 'partnerCode', header: 'Mã khách', type: 'code' },
                              { key: 'partnerName', header: 'Tên khách', value: (r) => r.partnerName ?? '' },
                              { key: 'branchCode', header: 'Chi nhánh', type: 'code' },
                              { key: 'total', header: 'Phải thu từ người mua (ghi Nợ)', type: 'money', sum: true },
                              { key: 'goods', header: 'Hàng hoá', band: 'Ghi Có tài khoản doanh thu', type: 'money', sum: true },
                              { key: 'finished', header: 'Thành phẩm', band: 'Ghi Có tài khoản doanh thu', type: 'money', sum: true },
                              { key: 'service', header: 'Dịch vụ', band: 'Ghi Có tài khoản doanh thu', type: 'money', sum: true },
                              { key: 'other', header: 'Số tiền', band: 'Tài khoản khác', type: 'money', sum: true },
                              { key: 'otherAccount', header: 'Số hiệu', band: 'Tài khoản khác', type: 'code' },
                              { key: 'account', header: 'Tài khoản', type: 'code' },
                              { key: 'contraAccount', header: 'TK đối ứng', type: 'code' },
                              { key: 'reasonCode', header: 'Lý do', type: 'code' },
                            ]}
                          />
                        )}
                      </Card>
      </FilterLayout>
      {entryId && <EntryOpen id={entryId} onClose={() => setEntryId(null)} />}
    </>
  );
}
