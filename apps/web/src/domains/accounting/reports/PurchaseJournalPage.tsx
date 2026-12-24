/** Nhật ký mua hàng. */
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, errorText } from '@/lib/api';
import { date, defaultTo, firstDayOfMonth, periodFrom, today } from '@/lib/format';
import { PageHeader } from '@/components/PageHeader';
import { FilterLayout } from '@/components/ReportPanel';
import { BranchSelect, DateRange } from '@/components/filters';
import { ErrorBox, Loading, Card, Field, Button } from '@/components/ui';
import { EntryOpen } from '../../../features/ledger/EntriesPage';
import { DataGrid } from '@/components/DataGrid';
import { PartnerPicker } from '@/components/pickers';
import { PrintButton } from '@/components/print';
import { PURCHASE_JOURNAL_TEMPLATES } from './print-templates/journalListing';

/* ------------------------------------------------------------------ ACC77 */
interface PurchaseCols { goods: number; materials: number; tools: number; other: number; total: number }

interface PurchaseJournalRow extends PurchaseCols { entryId: string; postingDate: string; docNo: string; invoiceNo: string | null; description: string; partnerCode: string | null; partnerName: string | null; creditAccount: string; otherAccount: string }
interface PurchaseJournalData { branches: { branchCode: string; rows: PurchaseJournalRow[]; totals: PurchaseCols }[]; totals: PurchaseCols; documents: number }

export function PurchaseJournalPage() {
  const [f, setF] = useState({ from: periodFrom(), to: defaultTo(), branchCodes: '', partnerCode: '' });
  const [partner, setPartner] = useState('');
  const [entryId, setEntryId] = useState<string | null>(null);
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const q = useQuery({ queryKey: ['purchase-journal', f], queryFn: () => api.get<PurchaseJournalData>('/api/v1/reports/purchase-journal', f) });
  const d = q.data;
  const band = 'Ghi Nợ các tài khoản';
  return (
    <>
      <PageHeader title="Sổ nhật ký mua hàng" code="ACC77" subtitle="Hàng hoá, nguyên liệu, công cụ mua theo từng phiếu nhập (mẫu S03a3)" helpKey="purchase-journal" />
      <FilterLayout
        print={<PrintButton screen="ACC77" templates={PURCHASE_JOURNAL_TEMPLATES} disabled={!d} getDocs={() => (d ? [{ ...f, branches: d.branches.length, rows: d.branches.flatMap((b) => b.rows.map((r) => ({ ...r, branchCode: b.branchCode }))) }] : [])} />}
        filters={
          <>
            <form className="report-form" onSubmit={(e) => { e.preventDefault(); set({ partnerCode: partner.trim() }); }}>
              <DateRange from={f.from} to={f.to} onChange={(from, to) => set({ from, to })} />
              <BranchSelect value={f.branchCodes} onChange={(branchCodes) => set({ branchCodes })} />
              <Field label="Nhà cung cấp"><PartnerPicker className="input w-lg" placeholder="Tất cả" value={partner} onChange={(v) => { setPartner(v); set({ partnerCode: v }); }} /></Field>
            </form>
          </>
        }
      >
        <Card>
                        <ErrorBox error={q.error ? errorText(q.error) : null} />
                        {q.isLoading ? <Loading /> : !d || d.documents === 0 ? (
                          // Trống thì nói rõ đang lọc gì và cho bỏ lọc một chạm — tránh tưởng phần mềm không có dữ liệu.
                          <div className="empty">
                            <div>Không có phiếu nhập mua đã ghi sổ từ <b>{date(f.from)}</b> đến <b>{date(f.to)}</b>{f.partnerCode ? <> của nhà cung cấp <b>{f.partnerCode}</b></> : null}{f.branchCodes ? ' ở các chi nhánh đã chọn' : ''}.</div>
                            <div className="muted" style={{ fontSize: 12, margin: '4px 0 8px' }}>Phiếu nháp / chờ duyệt chưa vào sổ nên chưa hiện ở đây.</div>
                            <div className="row" style={{ gap: 6, justifyContent: 'center', flexWrap: 'wrap' }}>
                              {f.from > firstDayOfMonth() && <Button type="button" variant="primary" size="sm" onClick={() => set({ from: firstDayOfMonth(), to: today() })}>Xem cả tháng này</Button>}
                              {f.partnerCode && <Button type="button" size="sm" onClick={() => { setPartner(''); set({ partnerCode: '' }); }}>Bỏ lọc nhà cung cấp</Button>}
                              {f.branchCodes && <Button type="button" size="sm" onClick={() => set({ branchCodes: '' })}>Mọi chi nhánh</Button>}
                            </div>
                          </div>
                        ) : (
                          <DataGrid
                            storageKey="acc77"
                            rows={d.branches.flatMap((b) => [
                              ...b.rows.map((r) => ({ ...r, branchCode: b.branchCode, kind: 'data' as const })),
                              { ...b.totals, entryId: `sum-${b.branchCode}`, postingDate: '', docNo: '', invoiceNo: null, description: `Cộng chi nhánh ${b.branchCode}`, partnerCode: null, partnerName: null, creditAccount: '', otherAccount: '', branchCode: b.branchCode, kind: 'subtotal' as const },
                            ])}
                            rowKey={(r) => r.entryId}
                            rowKind={(r) => r.kind}
                            onRowClick={(r) => {
                              if (r.kind !== 'data') return;
                              setEntryId(r.entryId);
                            }}
                            columns={[
                              { key: 'postingDate', header: 'Ngày ghi sổ', type: 'date' },
                              { key: 'docNo', header: 'Số chứng từ', type: 'code' },
                              { key: 'invoiceNo', header: 'Số HĐ', type: 'code' },
                              { key: 'supplier', header: 'Nhà cung cấp / diễn giải', value: (r) => (r.kind === 'subtotal' ? r.description : r.partnerName || r.description) },
                              { key: 'partnerCode', header: 'Mã NCC', type: 'code' },
                              { key: 'branchCode', header: 'Chi nhánh', type: 'code' },
                              { key: 'goods', header: 'Hàng hoá', band, type: 'money', sum: true },
                              { key: 'materials', header: 'Nguyên liệu, vật liệu', band, type: 'money', sum: true },
                              { key: 'tools', header: 'Công cụ, dụng cụ', band, type: 'money', sum: true },
                              { key: 'other', header: 'Số tiền TK khác', band, type: 'money', sum: true },
                              { key: 'otherAccount', header: 'Số hiệu TK khác', band, type: 'code' },
                              { key: 'total', header: 'Phải trả người bán (ghi Có)', type: 'money', sum: true },
                            ]}
                          />
                        )}
                      </Card>
      </FilterLayout>
      {entryId && <EntryOpen id={entryId} onClose={() => setEntryId(null)} />}
    </>
  );
}
