/** Nhật ký thu tiền, chi tiền. */
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, errorText } from '@/lib/api';
import { defaultFrom, defaultTo } from '@/lib/format';
import { PageHeader } from '@/components/PageHeader';
import { FilterLayout } from '@/components/ReportPanel';
import { BranchSelect, DateRange } from '@/components/filters';
import { Empty, ErrorBox, Loading, Card, Field } from '@/components/ui';
import { EntryOpen } from '../../../features/ledger/EntriesPage';
import { DataGrid, type Column } from '@/components/DataGrid';
import { AccountPicker } from '@/components/pickers';
import { PrintButton } from '@/components/print';
import { CASH_JOURNAL_TEMPLATES } from './print-templates/journalListing';

/* ------------------------------------------------------------- ACC72 / ACC73 */
interface CashJournalRow { entryId: string; postingDate: string; docNo: string; description: string; partnerCode: string | null; partnerName: string | null; branchCode: string; amount: number; cells: number[]; other: number; otherAccount: string }

interface CashJournalData { direction: 'in' | 'out'; columns: string[]; rows: CashJournalRow[]; totals: { amount: number; cells: number[]; other: number }; truncated: boolean }
const DEFAULT_COLUMNS = { in: '511,3331,131,112,1388', out: '331,1331,642,641,112' };

export function CashJournalPage({ direction }: { direction: 'in' | 'out' }) {
  const thu = direction === 'in';
  const [f, setF] = useState({ from: defaultFrom(), to: defaultTo(), branchCodes: '', account: '111', direction, columns: DEFAULT_COLUMNS[direction] });
  const [draft, setDraft] = useState({ account: f.account, columns: f.columns });
  const [entryId, setEntryId] = useState<string | null>(null);
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const q = useQuery({ queryKey: ['cash-journal', f], queryFn: () => api.get<CashJournalData>('/api/v1/reports/cash-journal', f) });
  const d = q.data;
  const apply = () => set({ account: draft.account.trim() || '111', columns: draft.columns.replace(/\s/g, '') });
  return (
    <>
      <PageHeader
        title={thu ? 'Sổ nhật ký thu tiền' : 'Sổ nhật ký chi tiền'}
        code={thu ? 'ACC72' : 'ACC73'}
        subtitle={thu ? 'Các khoản thu tiền trong kỳ, chia cột theo tài khoản ghi Có (mẫu S03a1)' : 'Các khoản chi tiền trong kỳ, chia cột theo tài khoản ghi Nợ (mẫu S03a2)'}
        helpKey="cash-journal"
      />
      <FilterLayout
        print={<PrintButton screen={thu ? 'ACC72' : 'ACC73'} templates={CASH_JOURNAL_TEMPLATES} disabled={!d} getDocs={() => (d ? [{ ...f, direction: d.direction, columns: d.columns, rows: d.rows }] : [])} />}
        filters={
          <>
            <form className="report-form" onSubmit={(e) => { e.preventDefault(); apply(); }}>
              <Field label="Tài khoản tiền"><AccountPicker className="input w-md" value={draft.account} onChange={(v) => { setDraft({ ...draft, account: v }); set({ account: v || '111' }); }} /></Field>
              <DateRange from={f.from} to={f.to} onChange={(from, to) => set({ from, to })} />
              <BranchSelect value={f.branchCodes} onChange={(branchCodes) => set({ branchCodes })} />
              <Field label="Cột tài khoản đối ứng (tối đa 5, cách nhau dấu phẩy)"><AccountPicker multiple className="input w-lg mono" value={draft.columns} onChange={(v) => { setDraft({ ...draft, columns: v }); set({ columns: v }); }} /></Field>
            </form>
          </>
        }
      >
        <Card>
                        <ErrorBox error={q.error ? errorText(q.error) : null} />
                        {q.isLoading ? <Loading /> : !d || d.rows.length === 0 ? <Empty text={thu ? 'Không có khoản thu nào trong khoảng này' : 'Không có khoản chi nào trong khoảng này'} /> : (
                          <DataGrid
                            storageKey={thu ? 'acc72' : 'acc73'}
                            rows={d.rows}
                            rowKey={(r, i) => `${r.entryId}-${i}`}
                            onRowClick={(r) => setEntryId(r.entryId)}
                            note={d.truncated ? 'chỉ hiện 20.000 dòng đầu' : undefined}
                            columns={[
                              { key: 'postingDate', header: 'Ngày', type: 'date' },
                              { key: 'docNo', header: 'Số chứng từ', type: 'code' },
                              { key: 'description', header: 'Diễn giải' },
                              { key: 'partner', header: 'Đối tượng', value: (r) => [r.partnerCode, r.partnerName].filter(Boolean).join(' ') },
                              { key: 'branchCode', header: 'Chi nhánh', type: 'code', hidden: true },
                              { key: 'amount', header: `${thu ? 'Ghi Nợ TK' : 'Ghi Có TK'} ${f.account}`, type: 'money', sum: true },
                              ...d.columns.map((c, k): Column<CashJournalRow> => ({ key: `c${k}`, header: c, band: thu ? 'Ghi Có các tài khoản' : 'Ghi Nợ các tài khoản', type: 'money', sum: true, value: (r) => r.cells[k] })),
                              { key: 'other', header: 'Số tiền TK khác', band: thu ? 'Ghi Có các tài khoản' : 'Ghi Nợ các tài khoản', type: 'money', sum: true },
                              { key: 'otherAccount', header: 'Số hiệu TK khác', band: thu ? 'Ghi Có các tài khoản' : 'Ghi Nợ các tài khoản', type: 'code' },
                            ]}
                          />
                        )}
                      </Card>
      </FilterLayout>
      {entryId && <EntryOpen id={entryId} onClose={() => setEntryId(null)} />}
    </>
  );
}
