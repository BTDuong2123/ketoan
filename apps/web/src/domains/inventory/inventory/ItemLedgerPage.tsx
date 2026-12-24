/** Sổ chi tiết hàng hoá. */
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, errorText } from '@/lib/api';
import { defaultFrom, defaultTo, money } from '@/lib/format';
import { PageHeader } from '@/components/PageHeader';
import { FilterLayout } from '@/components/ReportPanel';
import { BranchSelect, DateRange } from '@/components/filters';
import { Empty, ErrorBox, Loading, Card, Field } from '@/components/ui';
import { DataGrid } from '@/components/DataGrid';
import { DocumentDetail } from '../../../features/documents/DocumentDetail';
import { ItemPicker } from '@/components/pickers';
import { PrintButton } from '@/components/print';
import { ITEM_LEDGER_TEMPLATES } from './print-templates/stock';

/* ------------------------------------------------------------------ ACC82 */
interface LedgerRow { eventId: string; docDate: string; docNo: string; docType: string; kindLabel: string; branchCode: string; inQty: number; inValue: number; outQty: number; outValue: number; balanceQty: number; balanceValue: number; uncosted: boolean }

interface ItemLedger { sku: string; name: string; unit: string; opening: { qty: number; value: number }; rows: LedgerRow[]; closing: { qty: number; value: number } }

export function ItemLedgerPage() {
  const [f, setF] = useState({ from: defaultFrom(), to: defaultTo(), branchCodes: '', warehouseCodes: '', sku: '' });
  const [sku, setSku] = useState('');
  const [docId, setDocId] = useState<string | null>(null);
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const q = useQuery({ queryKey: ['item-ledger', f], enabled: Boolean(f.sku), queryFn: () => api.get<ItemLedger>('/api/v1/inventory/item-ledger', f) });
  const d = q.data;
  return (
    <>
      <PageHeader title="Sổ chi tiết hàng hoá" code="ACC82" subtitle="Từng lần nhập, xuất của một mặt hàng và tồn luỹ kế" helpKey="item-ledger" />
      <FilterLayout
        print={<PrintButton screen="ACC82" templates={ITEM_LEDGER_TEMPLATES} disabled={!d} getDocs={() => (d ? [{ ...d, from: f.from, to: f.to, branchCodes: f.branchCodes, warehouseCodes: f.warehouseCodes }] : [])} />}
        filters={
          <>
            <form className="report-form" onSubmit={(e) => { e.preventDefault(); set({ sku: sku.trim() }); }}>
              <Field label="Mã hàng"><ItemPicker className="input w-lg" value={sku} onChange={(v) => { setSku(v); set({ sku: v }); }} placeholder="Bấm để chọn mã hàng" /></Field>
              <DateRange from={f.from} to={f.to} onChange={(from, to) => set({ from, to })} />
              <BranchSelect value={f.branchCodes} onChange={(branchCodes) => set({ branchCodes })} warehouses={{ value: f.warehouseCodes, onChange: (warehouseCodes) => set({ warehouseCodes }) }} />
            </form>
          </>
        }
      >
        <Card>
                        <ErrorBox error={q.error ? errorText(q.error) : null} />
                        {!f.sku ? <Empty text="Chưa chọn mặt hàng — bấm vào ô Mã hàng ở trên để tìm theo mã hoặc tên." /> : q.isLoading ? <Loading /> : !d ? null : (
                          <>
                            <div className="card-body">
                              <b className="mono">{d.sku}</b> {d.name} {d.unit && `(${d.unit})`} · Tồn đầu: <b>{d.opening.qty.toLocaleString('vi-VN')}</b> = {money(d.opening.value)} · Tồn cuối: <b>{d.closing.qty.toLocaleString('vi-VN')}</b> = {money(d.closing.value)}
                            </div>
                            {!d.rows.length ? <Empty text="Không có phát sinh trong khoảng này" /> : (
                              <DataGrid
                                storageKey="acc82"
                                rows={d.rows}
                                rowKey={(r, i) => `${r.eventId}-${i}`}
                                onRowClick={(r) => setDocId(r.eventId)}
                                columns={[
                                  { key: 'docDate', header: 'Ngày', type: 'date' },
                                  { key: 'docNo', header: 'Số chứng từ', type: 'code' },
                                  { key: 'kindLabel', header: 'Nghiệp vụ' },
                                  { key: 'branchCode', header: 'Chi nhánh', type: 'code' },
                                  { key: 'inQty', header: 'Số lượng', band: 'Nhập', type: 'qty', sum: true },
                                  { key: 'inValue', header: 'Giá trị', band: 'Nhập', type: 'money', sum: true },
                                  { key: 'outQty', header: 'Số lượng', band: 'Xuất', type: 'qty', sum: true },
                                  { key: 'outValue', header: 'Giá trị', band: 'Xuất', type: 'money', sum: true },
                                  { key: 'balanceQty', header: 'Số lượng', band: 'Tồn', type: 'qty' },
                                  { key: 'balanceValue', header: 'Giá trị', band: 'Tồn', type: 'money' },
                                ]}
                              />
                            )}
                          </>
                        )}
                      </Card>
      </FilterLayout>
      {docId && <DocumentDetail id={docId} onClose={() => setDocId(null)} />}
    </>
  );
}
