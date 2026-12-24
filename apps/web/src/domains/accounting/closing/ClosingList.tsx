/** Kết chuyển: danh sách các lần đã chạy. */
import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, Eye, FileSpreadsheet, Plus, RefreshCw, Search, Trash2 } from 'lucide-react';
import { api, errorText } from '@/lib/api';
import { dateTime } from '@/lib/format';
import { ReportSideLayout, SideField } from '@/components/ReportPanel';
import { DataGrid, type Column } from '@/components/DataGrid';
import { useAuth } from '@/lib/auth';
import { ErrorBox, Loading, Modal, Alert, Button, Card, Badge } from '@/components/ui';
import { lastMonth, type Run, monthText, ProfitText, STATUS_TEXT, staleText } from './closing-common';
import { ClosingAddForm } from './ClosingAddForm';
import { ClosingViewForm } from './ClosingViewForm';
import { CatalogueList } from './ClosingCatalogue';
import { YearEndTab } from './YearEndTab';

/** Danh sách phiếu kết chuyển (CtrlClosingEntryList của phần mềm cũ). */
export function ClosingList() {
  const qc = useQueryClient();
  const { can } = useAuth();
  const y = Number(lastMonth().slice(0, 4));
  const [df, setDf] = useState({ from: `${y}-01-01`, to: `${y}-12-31` });
  const [f, setF] = useState(df);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [sel, setSel] = useState<Run | null>(null);
  const [adding, setAdding] = useState<{ period?: string; branchCodes?: string } | null>(null);
  const [viewing, setViewing] = useState<Run | null>(null);
  const [catalogue, setCatalogue] = useState(false);
  const [yearEnd, setYearEnd] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const exportRef = useRef<(() => void) | null>(null);
  const viewRef = useRef<Run[]>([]);

  const runs = useQuery({ queryKey: ['closing-runs', f], queryFn: () => api.get<Run[]>('/api/v1/closing/runs', f) });
  const rows = runs.data ?? [];
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['closing-runs'] }); void qc.invalidateQueries({ queryKey: ['documents'] }); };
  const cancel = useMutation({
    mutationFn: async (v: { runs: Run[]; reason: string }) => {
      const failed: string[] = [];
      for (const r of v.runs) {
        try { await api.post('/api/v1/documents/cancel', { docKey: r.docKey, reason: v.reason }); } catch (e) { failed.push(`${r.docNo}: ${errorText(e)}`); }
      }
      return { done: v.runs.length - failed.length, failed };
    },
    onSuccess: (r) => { setChecked(new Set()); setSel(null); setNotice(`Đã xoá (huỷ) ${r.done} phiếu kết chuyển.${r.failed.length ? ` Không xoá được: ${r.failed.join('; ')}` : ''}`); refresh(); },
  });
  const search = () => {
    if (df.from > df.to) { window.alert('Từ ngày phải trước đến ngày'); return; }
    setF(df); setChecked(new Set()); setNotice(null);
    void qc.invalidateQueries({ queryKey: ['closing-runs'] });
  };
  const view = () => { if (!sel) { window.alert('Bạn chưa chọn chứng từ!'); return; } setViewing(sel); };
  const remove = () => {
    const picked = rows.filter((r) => checked.has(r.id) && r.status === 'posted');
    if (!picked.length) { window.alert('Bạn chưa tích chọn phiếu để xóa'); return; }
    if (!window.confirm(`Bạn có chắc chắn muốn xóa ${picked.length} chứng từ đã chọn không?\n\nPhiếu kết chuyển được huỷ: bút toán kết chuyển bị đảo, số dư doanh thu, chi phí của kỳ trở lại như trước.`)) return;
    const reason = window.prompt('Lý do xoá phiếu kết chuyển:', 'Xoá phiếu kết chuyển');
    if (reason?.trim()) cancel.mutate({ runs: picked, reason: reason.trim() });
  };
  const allChecked = rows.length > 0 && viewRef.current.length > 0 && viewRef.current.every((r) => checked.has(r.id));
  const toggle = (id: string, on: boolean) => setChecked((s) => { const n = new Set(s); if (on) n.add(id); else n.delete(id); return n; });

  const columns: Column<Run>[] = [
    { key: 'period', header: 'Kỳ kế toán', width: 100, value: (r) => (r.kind === 'year-end' ? `LN năm ${Number(r.period.slice(0, 4)) - 1}` : monthText(r.period)) },
    { key: 'postedAt', header: 'Ngày tạo', width: 135, value: (r) => r.postedAt ?? '', render: (r) => dateTime(r.postedAt) },
    { key: 'docNo', header: 'Số phiếu chuyển', type: 'code', width: 135 },
    { key: 'branch', header: 'Chi nhánh', width: 160, value: (r) => `${r.branchCode} — ${r.branchName}` },
    { key: 'createdBy', header: 'User', width: 110 },
    { key: 'description', header: 'Diễn giải', width: 190 },
    { key: 'total', header: 'Số tiền', type: 'money', width: 130, hidden: true },
    { key: 'profit', header: 'Kết quả', width: 140, hidden: true, value: (r) => r.profit ?? 0, render: (r) => <ProfitText value={r.profit} /> },
    {
      key: 'state', header: 'Tình trạng', width: 150, title: 'Tình trạng (thêm của ketoan)',
      value: (r) => [STATUS_TEXT[r.status] ?? r.status, r.staleReasons.length ? 'Cần kết chuyển lại' : '', r.residuals.length ? 'Còn số dư' : ''].filter(Boolean).join(', '),
      render: (r) => (
        <>
          <span className={`badge ${r.status === 'posted' ? 'badge-ok' : r.status === 'cancelled' ? '' : 'badge-warn'}`}>{STATUS_TEXT[r.status] ?? r.status}</span>
          {r.staleReasons.length > 0 && <> <Badge tone="bad" title={staleText(r.staleReasons)}>Cần kết chuyển lại</Badge></>}
          {r.residuals.length > 0 && <> <Badge tone="warn" title={r.residuals.map((x) => x.account).join(', ')}>Còn số dư</Badge></>}
        </>
      ),
    },
    // Cột Chọn ở cuối lưới như phần mềm cũ (tích để Xóa nhiều phiếu).
    {
      key: 'select', header: <input type="checkbox" title="Chọn tất cả đang hiện" checked={allChecked} onChange={(e) => setChecked(e.target.checked ? new Set(viewRef.current.map((r) => r.id)) : new Set())} />,
      title: 'Chọn', width: 50, noFilter: true, noSort: true,
      render: (r) => <input type="checkbox" checked={checked.has(r.id)} disabled={r.status !== 'posted'} onClick={(e) => e.stopPropagation()} onChange={(e) => toggle(r.id, e.target.checked)} />,
    },
  ];

  const panel = (
    <>
      <SideField label="Từ ngày"><input type="date" className="input" value={df.from} onChange={(e) => setDf((x) => ({ ...x, from: e.target.value }))} /></SideField>
      <SideField label="Đến ngày"><input type="date" className="input" value={df.to} min={df.from} onChange={(e) => setDf((x) => ({ ...x, to: e.target.value }))} /></SideField>
      <div className="report-actions">
        <Button type="button" variant="primary" onClick={search} disabled={runs.isFetching}><Search size={14} /> Tìm kiếm</Button>
      </div>
    </>
  );

  return (
    <>
      <ReportSideLayout panel={panel}>
        <Card>
                        <div className="catalog-toolbar">
                          {can('periods:lock') && <Button size="sm" onClick={() => setAdding({})}><Plus size={14} /> Thêm</Button>}
                          <Button size="sm" onClick={view} title="Xem phiếu đang chọn (hoặc bấm đúp dòng)"><Eye size={14} /> Xem</Button>
                          {can('periods:lock') && <Button size="sm" onClick={remove} disabled={cancel.isPending} title="Xoá các phiếu đã tích ở cột Chọn"><Trash2 size={14} /> Xóa{checked.size ? ` (${checked.size})` : ''}</Button>}
                          <Button size="sm" onClick={() => void runs.refetch()} disabled={runs.isFetching}><RefreshCw size={14} className={runs.isFetching ? 'spin' : undefined} /> Nạp</Button>
                          <Button size="sm" onClick={() => setCatalogue(true)}><BookOpen size={14} /> Bút toán kết chuyển mẫu</Button>
                          <Button size="sm" onClick={() => exportRef.current?.()} disabled={!rows.length}><FileSpreadsheet size={14} /> Xuất</Button>
                          <span className="spacer" />
                          {can('periods:lock') && <Button variant="ghost" size="sm" onClick={() => setYearEnd(true)} title="Đầu năm mới: chuyển lợi nhuận năm nay (4212) sang lợi nhuận năm trước (4211)">Lợi nhuận năm trước</Button>}
                        </div>
                        <ErrorBox error={runs.error ? errorText(runs.error) : cancel.error ? errorText(cancel.error) : null} />
                        {notice && <Alert tone="ok" style={{ margin: 8 }}>{notice}</Alert>}
                        {runs.isLoading ? <Loading /> : (
                          <DataGrid
                            storageKey="acc6-closing-vouchers"
                            exportName="Danh sách phiếu kết chuyển"
                            exportRef={exportRef}
                            viewRef={viewRef}
                            rows={rows}
                            rowKey={(r) => r.id}
                            onSelect={setSel}
                            onRowDoubleClick={(r) => setViewing(r)}
                            rowClassName={(r) => (checked.has(r.id) ? 'selected' : r.status === 'cancelled' ? 'muted' : '')}
                            groupable
                            footerLabel={false}
                            emptyText="Không có phiếu kết chuyển trong khoảng ngày này"
                            note={`${rows.length} phiếu · bấm đúp một dòng để xem`}
                            columns={columns}
                          />
                        )}
                      </Card>
      </ReportSideLayout>
      {adding && <ClosingAddForm initialPeriod={adding.period} initialBranches={adding.branchCodes} onClose={() => setAdding(null)} onDone={(msg) => { setAdding(null); setSel(null); setNotice(msg); refresh(); }} />}
      {viewing && <ClosingViewForm run={viewing} onClose={() => setViewing(null)} onRerun={(r) => { setViewing(null); setAdding({ period: r.period, branchCodes: r.branchCode }); }} />}
      {catalogue && <CatalogueList onClose={() => setCatalogue(false)} />}
      {yearEnd && <Modal wide title="Lợi nhuận năm trước" onClose={() => setYearEnd(false)} footer={<Button onClick={() => setYearEnd(false)}>Đóng</Button>}><div className="full"><YearEndTab /></div></Modal>}
    </>
  );
}
