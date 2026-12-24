/** Báo cáo nhập xuất tồn. */
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, errorText } from '@/lib/api';
import { defaultTo, periodFrom } from '@/lib/format';
import { PageHeader } from '@/components/PageHeader';
import { FilterLayout } from '@/components/ReportPanel';
import { BranchSelect, DateRange } from '@/components/filters';
import { Empty, ErrorBox, Loading, Card, Field } from '@/components/ui';
import { DataGrid, type Column } from '@/components/DataGrid';
import { PrintButton } from '@/components/print';
import { STOCK_TEMPLATES, type StockSheet } from './print-templates/stock';

/* ------------------------------------------------------------------ ACC83 */
interface StockFigures { openingQty: number; openingValue: number; inQty: number; inValue: number; outQty: number; outValue: number; closingQty: number; closingValue: number; purchaseQty: number; purchaseValue: number; cogsQty: number; cogsValue: number; uncosted: number }

interface StockRow extends StockFigures { branchCode: string; branchName: string; sku: string; name: string; unit: string }
interface StockData { rows: StockRow[]; uncosted: number }
interface GroupRow extends StockFigures { key: string; label: string; skuCount: number }
interface GroupData { rows: GroupRow[]; uncosted: number; purchaseOnly: boolean }

const STOCK_VIEWS: [string, string][] = [
  ['item', 'Mặt hàng (chi tiết)'], ['itemGroup', 'Nhóm hàng'], ['itemType', 'Loại hàng'], ['brand', 'Nhãn hiệu'], ['industry', 'Ngành hàng'], ['postingGroup', 'Nhóm hạch toán (hàng thường, khuyến mại…)'],
  ['branch', 'Chi nhánh'], ['supplier', 'Nhà cung cấp (mua hàng)'], ['supplierGroup', 'Nhóm nhà cung cấp (mua hàng)'],
];

const figureCols = (stock: boolean, extra: boolean): Column<StockFigures>[] => [
  ...(stock ? ([
    { key: 'openingQty', header: 'SL tồn đầu', type: 'qty', sum: true },
    { key: 'openingValue', header: 'TT Tồn đầu', type: 'money', sum: true },
    { key: 'inQty', header: 'SL nhập', type: 'qty', sum: true },
    { key: 'inValue', header: 'TT nhập', type: 'money', sum: true },
    { key: 'outQty', header: 'SL xuất', type: 'qty', sum: true },
    { key: 'outValue', header: 'TT xuất', type: 'money', sum: true },
    { key: 'closingQty', header: 'SL tồn cuối', type: 'qty', sum: true },
    { key: 'closingValue', header: 'TT tồn cuối', type: 'money', sum: true },
  ] satisfies Column<StockFigures>[]) : []),
  { key: 'purchaseQty', header: 'Số lượng', band: 'Mua hàng (trừ trả lại)', type: 'qty', sum: true, hidden: !extra },
  { key: 'purchaseValue', header: 'Giá trị', band: 'Mua hàng (trừ trả lại)', type: 'money', sum: true, hidden: !extra },
  ...(stock ? ([
    { key: 'cogsQty', header: 'Số lượng', band: 'Giá vốn hàng bán', type: 'qty', sum: true, hidden: !extra },
    { key: 'cogsValue', header: 'Giá trị', band: 'Giá vốn hàng bán', type: 'money', sum: true, hidden: !extra },
  ] satisfies Column<StockFigures>[]) : []),
];

export function StockMovementPage() {
  const [f, setF] = useState({ from: periodFrom(), to: defaultTo(), branchCodes: '', warehouseCodes: '', search: '' });
  const [view, setView] = useState('item');
  const [search, setSearch] = useState('');
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const q = useQuery({ queryKey: ['stock-movement', f], enabled: view === 'item', queryFn: () => api.get<StockData>('/api/v1/inventory/stock-movement', f) });
  const g = useQuery({ queryKey: ['stock-summary', f, view], enabled: view !== 'item', queryFn: () => api.get<GroupData>('/api/v1/inventory/stock-summary', { ...f, groupBy: view }) });
  const d = view === 'item' ? q.data : g.data;
  const viewLabel = STOCK_VIEWS.find(([k]) => k === view)?.[1] ?? '';
  const sheet = (): StockSheet[] => {
    if (!d) return [];
    const base = { from: f.from, to: f.to, branchCodes: f.branchCodes, warehouseCodes: f.warehouseCodes, view, viewLabel };
    return view === 'item'
      ? [{ ...base, rows: (q.data?.rows ?? []).map((r) => ({ ...r, code: r.sku })) }]
      : [{ ...base, purchaseOnly: g.data?.purchaseOnly, rows: (g.data?.rows ?? []).map((r) => ({ ...r, code: r.key, name: r.label })) }];
  };
  return (
    <>
      <PageHeader title="Báo cáo nhập xuất tồn hàng hoá" code="ACC83" subtitle="Tồn đầu, nhập, xuất, tồn cuối, mua hàng, giá vốn theo mặt hàng hoặc gom theo nhóm, loại, nhãn hiệu, ngành hàng, chi nhánh, nhà cung cấp" helpKey="stock-movement" />
      <FilterLayout
        print={<PrintButton screen="ACC83" templates={STOCK_TEMPLATES} disabled={!d} getDocs={sheet} />}
        filters={
          <>
            <form className="report-form" onSubmit={(e) => { e.preventDefault(); set({ search: search.trim() }); }}>
              <DateRange from={f.from} to={f.to} onChange={(from, to) => set({ from, to })} />
              <BranchSelect value={f.branchCodes} onChange={(branchCodes) => set({ branchCodes })} warehouses={{ value: f.warehouseCodes, onChange: (warehouseCodes) => set({ warehouseCodes }) }} />
              <Field label="Xem theo"><select className="select input" value={view} onChange={(e) => setView(e.target.value)}>{STOCK_VIEWS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
              <Field label="Mã / tên hàng"><input className="input w-md" value={search} onChange={(e) => setSearch(e.target.value)} onBlur={() => set({ search: search.trim() })} /></Field>
            </form>
          </>
        }
      >
        <Card>
                        <ErrorBox error={q.error ? errorText(q.error) : g.error ? errorText(g.error) : null} />
                        {g.data?.purchaseOnly && view !== 'item' && <div className="card-body muted" style={{ paddingTop: 0 }}>Gom theo nhà cung cấp chỉ có phần mua hàng trong kỳ (nhập mua trừ hàng trả nhà cung cấp), theo đối tượng của phiếu nhập.</div>}
                        {d && d.uncosted > 0 && <div className="card-body muted">Có {d.uncosted} lần xuất / nhập chưa có giá trị (tháng chưa tính giá vốn): cột giá trị chưa đầy đủ. Vào <b>Tính giá vốn</b> để tính.</div>}
                        {(view === 'item' ? q.isLoading : g.isLoading) ? <Loading /> : !d?.rows.length ? <Empty text="Không có hàng hoá phát sinh" /> : view === 'item' ? (
                          <DataGrid
                            storageKey="acc83-v2"
                            rows={q.data?.rows ?? []}
                            rowKey={(r) => `${r.branchCode}-${r.sku}`}
                            exportName={`nhap-xuat-ton-${f.from}-${f.to}`}
                            columns={[
                              { key: 'sku', header: 'Mã hàng', type: 'code' },
                              { key: 'name', header: 'Diễn giải' },
                              { key: 'unit', header: 'Đơn vị' },
                              ...(figureCols(true, false) as Column<StockRow>[]),
                              { key: 'branchCode', header: 'Chi nhánh', type: 'code' },
                            ]}
                          />
                        ) : (
                          <DataGrid
                            storageKey={`acc83-${view}-v2`}
                            rows={g.data?.rows ?? []}
                            rowKey={(r) => r.key}
                            exportName={`nhap-xuat-ton-theo-${view}-${f.from}-${f.to}`}
                            exportTitle={`Nhập xuất tồn theo ${viewLabel.toLowerCase()}`}
                            columns={[
                              { key: 'key', header: 'Mã', type: 'code' },
                              { key: 'label', header: viewLabel.replace(/ \(.*\)$/, '') },
                              { key: 'skuCount', header: 'Số mặt hàng', type: 'number' },
                              ...(figureCols(!g.data?.purchaseOnly, true) as Column<GroupRow>[]),
                            ]}
                          />
                        )}
                      </Card>
      </FilterLayout>
    </>
  );
}
