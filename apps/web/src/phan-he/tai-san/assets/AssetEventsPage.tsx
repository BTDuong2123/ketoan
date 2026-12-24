/** Điều chuyển, đánh giá lại, ghi giảm, kiểm kê tài sản. */
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { api, errorText } from '@/lib/api';
import { defaultTo, money } from '@/lib/format';
import { useAuth } from '@/lib/auth';
import { PageHeader } from '@/components/PageHeader';
import { FilterLayout } from '@/components/ReportPanel';
import { DateRange } from '@/components/filters';
import { Empty, ErrorBox, Field, Loading, Modal, Card, Button, Alert } from '@/components/ui';
import { DataGrid, type Column } from '@/components/DataGrid';
import type { AssetEvent } from './assets-common';
import { EventDialog } from './AssetDialogs';

/* ------------------------------------------------------------------ ACC32, ACC33, ACC35 */
type EventPageKind = 'revaluation' | 'transfer' | 'audit';

const EVENT_META: Record<EventPageKind, { title: string; code: string; subtitle: string }> = {
  revaluation: { title: 'Đánh giá lại tài sản', code: 'ACC32', subtitle: 'Điều chỉnh nguyên giá, khấu hao luỹ kế, thời gian sử dụng còn lại; mức trích mới tính từ tháng đánh giá lại' },
  transfer: { title: 'Điều chuyển tài sản', code: 'ACC33', subtitle: 'Chuyển tài sản giữa chi nhánh; tháng điều chuyển chia số trích theo ngày cho hai nơi' },
  audit: { title: 'Kiểm kê tài sản', code: 'ACC35', subtitle: 'Ghi kết quả kiểm kê từng tài sản: còn, hỏng, không dùng, thiếu' },
};

export function AssetEventsPage({ kind }: { kind: EventPageKind }) {
  const meta = EVENT_META[kind];
  const qc = useQueryClient();
  const { can } = useAuth();
  const [f, setF] = useState({ from: `${new Date().getFullYear()}-01-01`, to: defaultTo() });
  const [adding, setAdding] = useState(false);
  const [posting, setPosting] = useState<AssetEvent | null>(null);
  const q = useQuery({ queryKey: ['asset-events', kind, f], queryFn: () => api.get<AssetEvent[]>('/api/v1/asset-events', { kind, ...f }) });
  const del = useMutation({ mutationFn: (id: string) => api.delete(`/api/v1/asset-events/${id}`), onSuccess: () => { void qc.invalidateQueries({ queryKey: ['asset-events'] }); void qc.invalidateQueries({ queryKey: ['assets'] }); } });
  const cols: Column<AssetEvent>[] = [
    { key: 'date', header: 'Ngày', type: 'date' },
    { key: 'docNo', header: 'Số phiếu', type: 'code' },
    { key: 'assetCode', header: 'Mã tài sản', type: 'code' },
    { key: 'assetName', header: 'Tên tài sản' },
    ...(kind === 'revaluation' ? ([
      { key: 'costDelta', header: 'Chênh lệch nguyên giá', type: 'money', sum: true },
      { key: 'accumulatedDelta', header: 'Chênh lệch luỹ kế', type: 'money', sum: true },
      { key: 'remainingMonths', header: 'Số tháng còn lại', type: 'number' },
      { key: 'monthlyAmount', header: 'Mức tháng mới', type: 'money' },
    ] satisfies Column<AssetEvent>[]) : kind === 'transfer' ? ([
      { key: 'fromBranchCode', header: 'Từ chi nhánh', type: 'code' },
      { key: 'toBranchCode', header: 'Đến chi nhánh', type: 'code' },
      {
        key: 'postings', header: 'Hạch toán', noFilter: true, value: (r) => (r.postings ?? []).map((p) => p.docNo).join(', '),
        render: (r) => r.postings?.length
          ? <span className="mono">{r.postings.map((p) => p.docNo).join(', ')}</span>
          : can('documents:write') ? <Button size="sm" onClick={(e) => { e.stopPropagation(); setPosting(r); }}>Hạch toán…</Button> : null,
      },
    ] satisfies Column<AssetEvent>[]) : ([
      { key: 'branchCode', header: 'Chi nhánh', type: 'code' },
      { key: 'resultLabel', header: 'Kết quả' },
      { key: 'bookQuantity', header: 'SL sổ', type: 'number' },
      { key: 'actualQuantity', header: 'SL thực tế', type: 'number' },
    ] satisfies Column<AssetEvent>[])),
    { key: 'note', header: 'Ghi chú' },
    ...(can('catalog:write') ? [{ key: 'del', header: '', noFilter: true, noSort: true, value: () => '', render: (r: AssetEvent) => <Button variant="ghost" size="sm" title="Xoá" onClick={(e) => { e.stopPropagation(); if (window.confirm(kind === 'transfer' ? 'Xoá lần điều chuyển này? Tài sản trở về chi nhánh cũ.' : 'Xoá dòng này?')) del.mutate(r.id); }}><Trash2 size={15} /></Button> } as Column<AssetEvent>] : []),
  ];
  return (
    <>
      <PageHeader title={meta.title} code={meta.code} subtitle={meta.subtitle} helpKey="tai-san"
        actions={can('catalog:write') && <Button variant="primary" onClick={() => setAdding(true)}><Plus size={16} /> Thêm</Button>} />
      <FilterLayout
        filters={
          <>
            <DateRange from={f.from} to={f.to} onChange={(from, to) => setF({ from, to })} />
          </>
        }
      >
        <Card>
                        {kind === 'revaluation' && <div className="card-body muted" style={{ paddingTop: 0 }}>Nghiệp vụ này không tự ghi sổ cái: bút toán (nếu có) lập bằng phiếu kế toán. Phần mềm dùng số liệu ở đây để tính khấu hao các tháng sau.</div>}
                        {kind === 'transfer' && <div className="card-body muted" style={{ paddingTop: 0 }}>Điều chuyển trong cùng đơn vị hạch toán không ghi sổ: tháng điều chuyển chia số trích theo ngày cho hai nơi. Điều chuyển sang đơn vị hạch toán khác: bấm <b>Hạch toán…</b> để lập phiếu kế toán ở cả bên giao và bên nhận (qua phải thu / phải trả nội bộ).</div>}
                        <ErrorBox error={q.error ? errorText(q.error) : del.error ? errorText(del.error) : null} />
                        {q.isLoading ? <Loading /> : !q.data?.length ? <Empty text="Chưa có dòng nào trong khoảng ngày này" /> : <DataGrid storageKey={meta.code.toLowerCase()} rows={q.data} rowKey={(r) => r.id} columns={cols} />}
                      </Card>
      </FilterLayout>
      {adding && <EventDialog kind={kind} onClose={() => setAdding(false)} />}
      {posting && <TransferPostingDialog event={posting} onClose={() => setPosting(null)} />}
    </>
  );
}

interface TransferSuggestion {
  date: string; sameUnit: boolean; warnings: string[]; accumulated: number; remaining: number; posted: { docNo: string }[];
  asset: { code: string; name: string; cost: number }; from: { code: string; name: string }; to: { code: string; name: string };
  parts: { side: 'out' | 'in'; branchCode: string; description: string; lines: { debitAccount: string; creditAccount: string; amount: number; description: string; partnerCode?: string }[] }[];
}

/** FA-004: hạch toán một lần điều chuyển sang đơn vị hạch toán khác — hai phiếu kế toán, mỗi bên một phiếu. */
function TransferPostingDialog({ event, onClose }: { event: AssetEvent; onClose: () => void }) {
  const qc = useQueryClient();
  const [docDate, setDocDate] = useState(event.date);
  const q = useQuery({ queryKey: ['asset-transfer-posting', event.id], queryFn: () => api.get<TransferSuggestion>(`/api/v1/asset-events/${event.id}/transfer-posting`) });
  const save = useMutation({
    mutationFn: () => api.post(`/api/v1/asset-events/${event.id}/transfer-posting`, { docDate }),
    onSuccess: () => { for (const k of [['asset-events'], ['documents'], ['asset-transfer-posting']]) void qc.invalidateQueries({ queryKey: k }); onClose(); },
  });
  const s = q.data;
  const canPost = s && !s.sameUnit && !s.posted.length && s.parts.some((p) => p.lines.length);
  return (
    <Modal wide title={`Hạch toán điều chuyển ${event.assetCode} — ${event.fromBranchCode} → ${event.toBranchCode}`} onClose={onClose}
      footer={<>
        <Button onClick={onClose}>Đóng</Button>
        <Button variant="primary" disabled={!canPost || save.isPending} onClick={() => save.mutate()}>Lập 2 phiếu kế toán</Button>
      </>}>
      <Field label="Ngày hạch toán"><input type="date" className="input" value={docDate} onChange={(e) => setDocDate(e.target.value || event.date)} /></Field>
      <ErrorBox error={q.error ? errorText(q.error) : save.error ? errorText(save.error) : null} />
      {q.isLoading || !s ? <Loading /> : (
        <div className="full">
          <p style={{ margin: '4px 0 8px' }}>
            {s.asset.name}: nguyên giá <b>{money(s.asset.cost)}</b> · luỹ kế đến tháng trước điều chuyển <b>{money(s.accumulated)}</b> · còn lại <b>{money(s.remaining)}</b>
          </p>
          {s.warnings.map((w) => <Alert key={w} tone="warn" style={{ marginBottom: 6 }}>{w}</Alert>)}
          {!s.sameUnit && s.parts.map((p) => (
            <div key={p.side} style={{ marginTop: 8 }}>
              <b>{p.side === 'out' ? 'Bên giao' : 'Bên nhận'} — chi nhánh {p.branchCode}</b> <span className="muted">· {p.description}</span>
              {p.lines.length ? (
                <table className="grid" style={{ marginTop: 4 }}>
                  <thead><tr><th>Nợ</th><th>Có</th><th>Đối tượng</th><th>Diễn giải</th><th className="num">Số tiền</th></tr></thead>
                  <tbody>{p.lines.map((l, i) => <tr key={i}><td className="mono">{l.debitAccount}</td><td className="mono">{l.creditAccount}</td><td className="mono">{l.partnerCode ?? ''}</td><td>{l.description}</td><td className="num">{money(l.amount)}</td></tr>)}</tbody>
                </table>
              ) : <div className="muted">Không có dòng nào.</div>}
            </div>
          ))}
          <p className="muted" style={{ marginTop: 10 }}>Phiếu ghi vào sổ nhật ký chung. Cần sửa số thì huỷ phiếu và lập phiếu kế toán tay.</p>
        </div>
      )}
    </Modal>
  );
}
