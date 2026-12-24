/** Sổ tài sản, công cụ. */
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, errorText } from '@/lib/api';
import { defaultTo, periodFrom } from '@/lib/format';
import { PageHeader } from '@/components/PageHeader';
import { FilterLayout } from '@/components/ReportPanel';
import { BranchSelect, DateRange } from '@/components/filters';
import { Empty, ErrorBox, Field, Loading, Card } from '@/components/ui';
import { DataGrid, type Column } from '@/components/DataGrid';
import { PrintButton } from '@/components/print';
import { registerTemplates, type RegisterSheet } from './print-templates/assetRegister';
import { type AssetKind, STATUS_LABEL, KIND_LABEL } from './assets-common';

export const lastDay = (period: string) => new Date(Date.UTC(Number(period.slice(0, 4)), Number(period.slice(5, 7)), 0)).toISOString().slice(0, 10);

/* ------------------------------------------------------------------ Sổ tài sản */
export interface RegisterRow {
  code: string; name: string; kind: AssetKind; kindLabel: string; categoryName: string; branchCode: string; unit: string; quantity: number; startDate: string; usefulLifeMonths: number;
  assetAccount: string; depreciationAccount: string; expenseAccount: string; status: string; disposedDate: string | null; increased: boolean; decreased: boolean; overridden: boolean;
  originalCost: number; costAdjust: number; opening: number; charge: number; adjust: number; closing: number; remaining: number;
}

export interface RegisterData { rows: RegisterRow[]; totals: { originalCost: number; opening: number; charge: number; adjust: number; closing: number; remaining: number } }

export function RegisterGrid({ data, storageKey, onRowClick }: { data: RegisterData; storageKey: string; onRowClick?: (r: RegisterRow) => void }) {
  return (
    <DataGrid
      storageKey={storageKey}
      rows={data.rows}
      rowKey={(r) => r.code}
      onRowClick={onRowClick}
      columns={[
        { key: 'kindLabel', header: 'Nhóm' },
        { key: 'code', header: 'Mã', type: 'code' },
        { key: 'name', header: 'Tên' },
        { key: 'categoryName', header: 'Loại', hidden: true },
        { key: 'branchCode', header: 'Chi nhánh', type: 'code' },
        { key: 'startDate', header: 'Bắt đầu trích', type: 'date' },
        { key: 'usefulLifeMonths', header: 'Số tháng', type: 'number' },
        { key: 'originalCost', header: 'Nguyên giá', type: 'money', sum: true },
        { key: 'costAdjust', header: 'Đánh giá lại NG', type: 'money', sum: true, hidden: true },
        { key: 'opening', header: 'Luỹ kế đầu kỳ', type: 'money', sum: true },
        { key: 'charge', header: 'Trích trong kỳ', type: 'money', sum: true, bold: true },
        { key: 'adjust', header: 'Điều chỉnh luỹ kế', type: 'money', sum: true, hidden: true },
        { key: 'closing', header: 'Luỹ kế cuối kỳ', type: 'money', sum: true },
        { key: 'remaining', header: 'Giá trị còn lại', type: 'money', sum: true },
        { key: 'expenseAccount', header: 'TK chi phí', type: 'code' },
        { key: 'depreciationAccount', header: 'TK ghi Có', type: 'code' },
        { key: 'status', header: 'Tình trạng', value: (r) => (r.overridden ? 'Sửa tay' : r.decreased ? 'Giảm trong kỳ' : r.increased ? 'Tăng trong kỳ' : STATUS_LABEL[r.status] ?? r.status) },
      ] satisfies Column<RegisterRow>[]}
    />
  );
}

export interface RegisterPreset { title: string; code: string; subtitle: string; kind?: AssetKind }

export function AssetRegisterPage({ preset }: { preset: RegisterPreset }) {
  const [f, setF] = useState({ from: periodFrom(), to: defaultTo(), branchCodes: '', kind: preset.kind ?? '' });
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const q = useQuery({ queryKey: ['asset-register', f], queryFn: () => api.get<RegisterData>('/api/v1/assets/register', { ...f, kind: f.kind || undefined }) });
  const d = q.data;
  // Báo cáo phân bổ chi phí cần tên tài khoản chi phí: nạp khi bấm In.
  const sheet = async (): Promise<RegisterSheet[]> => {
    if (!d) return [];
    const accountNames = preset.code === 'ACC27'
      ? Object.fromEntries((await api.get<{ code: string; name: string }[]>('/api/v1/accounts', {}).catch(() => [])).map((a) => [a.code, a.name]))
      : undefined;
    return [{ code: preset.code, title: preset.title, from: f.from, to: f.to, branchCodes: f.branchCodes, kind: f.kind, rows: d.rows, accountNames }];
  };
  return (
    <>
      <PageHeader title={preset.title} code={preset.code} subtitle={preset.subtitle} helpKey="assets" />
      <FilterLayout
        print={<PrintButton screen={preset.code} templates={registerTemplates(preset.code)} disabled={!d?.rows.length} getDocs={sheet} />}
        filters={
          <>
            <DateRange from={f.from} to={f.to} onChange={(from, to) => set({ from, to })} />
            <BranchSelect value={f.branchCodes} onChange={(branchCodes) => set({ branchCodes })} />
            <Field label="Nhóm">
                              <select className="select input w-md" value={f.kind} onChange={(e) => set({ kind: e.target.value })}>
                                <option value="">Tất cả</option>
                                {Object.entries(KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                              </select>
                            </Field>
          </>
        }
      >
        <Card>
                        <ErrorBox error={q.error ? errorText(q.error) : null} />
                        {q.isLoading ? <Loading /> : !q.data?.rows.length ? <Empty /> : <RegisterGrid data={q.data} storageKey={preset.code.toLowerCase()} />}
                      </Card>
      </FilterLayout>
    </>
  );
}
