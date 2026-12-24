/** Kết chuyển: xem một lần đã chạy và chứng từ nguồn. */
import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FileSpreadsheet } from 'lucide-react';
import type { ClosingRule } from '@ketoan/contracts';
import { api, errorText } from '@/lib/api';
import { date, dateTime } from '@/lib/format';
import { DataGrid, type Column } from '@/components/DataGrid';
import { useAuth } from '@/lib/auth';
import { Empty, ErrorBox, Field, Loading, Modal, Money, Pager, Alert, Button } from '@/components/ui';
import { DocumentDetail } from '../../../features/documents/DocumentDetail';
import { type Run, monthText, STATUS_TEXT, ProfitText, staleText, Residuals } from './closing-common';
import { LOAI_LABEL } from './ClosingCatalogue';

/** Xem phiếu kết chuyển (frmViewClosingEntry "Thông tin bút toán kết chuyển"). */
export function ClosingViewForm({ run, onClose, onRerun }: { run: Run; onClose: () => void; onRerun: (r: Run) => void }) {
  const { can } = useAuth();
  const [sources, setSources] = useState(false);
  const [detail, setDetail] = useState<string | null>(null);
  const exportRef = useRef<(() => void) | null>(null);
  const doc = useQuery({ queryKey: ['document', run.id], queryFn: () => api.get<{ payload: { lines?: ViewLine[] } }>(`/api/v1/documents/${run.id}`) });
  // Phiếu kết chuyển tháng và phiếu Lợi nhuận năm trước đều lưu dòng dạng cặp Nợ / Có.
  const lines = doc.data?.payload.lines ?? [];
  // Cột như phần mềm cũ (LoadDanhMucButToanKetChuyenByIDKC): Tài khoản nợ, Tài khoản có, Diễn giải, Số tiền, Số dư cuối kỳ, Kiểu,
  // Khoản mục, Phòng ban, Hợp đồng. Phiếu kết chuyển ghi trước khi có các cột này: Số dư cuối kỳ, Kiểu, Phòng ban, Hợp đồng để trống.
  const cols: Column<ViewLine>[] = [
    { key: 'debitAccount', header: 'Tài khoản nợ', type: 'code', width: 110 },
    { key: 'creditAccount', header: 'Tài khoản có', type: 'code', width: 110 },
    { key: 'description', header: 'Diễn giải', width: 300 },
    { key: 'amount', header: 'Số tiền', type: 'money', width: 140, sum: true },
    { key: 'includeOpening', header: 'Số dư cuối kỳ', width: 110, value: (l) => (l.includeOpening ? 'Có' : ''), render: (l) => (l.includeOpening === undefined ? '' : <input type="checkbox" checked={l.includeOpening} readOnly />) },
    { key: 'mode', header: 'Kiểu', width: 260, value: (l) => (l.mode ? LOAI_LABEL[l.mode] : '') },
    { key: 'costItem', header: 'Khoản mục', type: 'code', width: 110 },
    { key: 'department', header: 'Phòng ban', type: 'code', width: 110 },
    { key: 'contract', header: 'Hợp đồng', type: 'code', width: 110 },
  ];
  return (
    <Modal wide title="Thông tin bút toán kết chuyển" onClose={onClose} footer={
      <>
        {run.sources && <Button onClick={() => setSources(true)}>Nguồn kết chuyển</Button>}
        <Button onClick={() => setDetail(run.id)}>Xem chứng từ</Button>
        {run.status === 'posted' && run.kind !== 'year-end' && can('periods:lock') && <Button onClick={() => onRerun(run)}>Kết chuyển lại</Button>}
        <span className="spacer" />
        <Button onClick={() => exportRef.current?.()} disabled={!lines.length}><FileSpreadsheet size={14} /> Xuất Excel</Button>
        <Button onClick={onClose}>Đóng</Button>
      </>
    }>
      <Field label="Kỳ kế toán"><input className="input" value={run.kind === 'year-end' ? `Lợi nhuận năm ${Number(run.period.slice(0, 4)) - 1}` : `Tháng ${monthText(run.period)}`} disabled /></Field>
      <Field label="Chi nhánh"><input className="input" value={`${run.branchCode} — ${run.branchName}`} disabled /></Field>
      <Field label="UserID"><input className="input" value={run.createdBy} disabled /></Field>
      <Field label="Ngày lập phiếu"><input className="input" value={dateTime(run.postedAt)} disabled /></Field>
      <div className="full">
        <div className="row" style={{ marginBottom: 6 }}>
          <span className="muted">Số phiếu <b className="mono">{run.docNo}</b> · ngày ghi sổ {date(run.docDate)} · lần {run.version} · {STATUS_TEXT[run.status] ?? run.status}</span>
          <span className="spacer" />
          <ProfitText value={run.profit} />
        </div>
        {run.staleReasons.length > 0 && <Alert tone="bad" style={{ marginBottom: 6 }}>Cần kết chuyển lại: {staleText(run.staleReasons)}.</Alert>}
        <Residuals rows={run.residuals} />
        <ErrorBox error={doc.error ? errorText(doc.error) : null} />
        {doc.isLoading ? <Loading /> : <DataGrid storageKey="acc6-xem-but-toan" exportName={`Phiếu kết chuyển ${run.docNo}`} exportRef={exportRef} rows={lines} rowKey={(_, i) => String(i)} footerLabel="Cộng" maxHeight="50vh" columns={cols} />}
      </div>
      {sources && <SourcesModal run={run} onClose={() => setSources(false)} onOpen={(id) => setDetail(id)} />}
      {detail && <DocumentDetail id={detail} onClose={() => setDetail(null)} />}
    </Modal>
  );
}

interface ViewLine {
  debitAccount: string; creditAccount: string; amount: number; description: string; costItem?: string | null; department?: string | null; contract?: string | null;
  mode?: ClosingRule['mode']; includeOpening?: boolean;
}

interface SourceRow { entryId: string; eventId: string | null; entryNo: string; docNo: string; docType: string; postingDate: string; description: string; debit: number; credit: number }

/** Nguồn của một lần kết chuyển: phát sinh từng tài khoản lúc chốt số; chọn tài khoản để xem các bút toán tạo nên số đó. */
function SourcesModal({ run, onClose, onOpen }: { run: Run; onClose: () => void; onOpen: (eventId: string) => void }) {
  const [account, setAccount] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const q = useQuery({
    queryKey: ['closing-sources', run.id, account, page],
    queryFn: () => api.get<{ total: number; page: number; pageSize: number; rows: SourceRow[] }>(`/api/v1/closing/runs/${run.id}/sources`, { account: account!, page }),
    enabled: Boolean(account),
  });
  const s = run.sources!;
  return (
    <Modal wide title={`Nguồn kết chuyển ${run.docNo}`} onClose={onClose} footer={<Button onClick={onClose}>Đóng</Button>}>
      <div className="full">
      <div className="muted" style={{ marginBottom: 8 }}>
        Chốt số lúc {dateTime(s.asOf)} · {s.entryCount.toLocaleString('vi-VN')} bút toán nguồn · quy tắc {run.rulesVersion === 0 ? 'mặc định' : run.rulesVersion === null ? '—' : `v.${run.rulesVersion}`}
        {run.staleReasons.length > 0 && <> · <span className="neg">lỗi thời: {staleText(run.staleReasons)}</span></>}
      </div>
      <table className="grid">
        <thead><tr><th>Tài khoản</th><th className="num">Phát sinh Nợ</th><th className="num">Phát sinh Có</th></tr></thead>
        <tbody>
          {s.byAccount.map((a) => (
            <tr key={a.account} className={`clickable ${account === a.account ? 'selected' : ''}`} onClick={() => { setAccount(a.account); setPage(1); }}>
              <td className="mono">{a.account}</td><td className="num"><Money value={a.debit} /></td><td className="num"><Money value={a.credit} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      {account && (
        <>
          <h3 style={{ fontSize: 14, margin: '14px 0 8px' }}>Bút toán vào tài khoản {account}</h3>
          <ErrorBox error={q.error ? errorText(q.error) : null} />
          {q.isLoading ? <Loading /> : !q.data?.rows.length ? <Empty /> : (
            <>
              <table className="grid">
                <thead><tr><th>Ngày</th><th>Số bút toán</th><th>Số chứng từ</th><th>Loại</th><th>Diễn giải</th><th className="num">Nợ</th><th className="num">Có</th></tr></thead>
                <tbody>
                  {q.data.rows.map((r) => (
                    <tr key={r.entryId} className={r.eventId ? 'clickable' : ''} onClick={() => r.eventId && onOpen(r.eventId)}>
                      <td>{date(r.postingDate)}</td><td className="mono">{r.entryNo}</td><td className="mono">{r.docNo}</td><td>{r.docType}</td><td>{r.description}</td>
                      <td className="num"><Money value={r.debit} /></td><td className="num"><Money value={r.credit} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <Pager page={q.data.page} pageSize={q.data.pageSize} total={q.data.total} onPage={setPage} />
            </>
          )}
        </>
      )}
      </div>
    </Modal>
  );
}
