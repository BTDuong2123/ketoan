/** Tính khấu hao, phân bổ. */
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorText } from '@/lib/api';
import { money } from '@/lib/format';
import { useAuth } from '@/lib/auth';
import { PageHeader } from '@/components/PageHeader';
import { Empty, ErrorBox, Field, Loading, Modal, Card, Button, Alert } from '@/components/ui';
import { thisMonth, parseMoney } from './assets-common';
import { type RegisterRow, type RegisterData, lastDay, RegisterGrid } from './AssetRegisterPage';

/* ------------------------------------------------------------------ ACC31 tính khấu hao, phân bổ */
interface RunResult {
  period: string;
  total: number; catchUpTotal: number; catchUpAssets: number; items: { code: string; name: string; kind: string; branchCode: string; amount: number; catchUp: number; overridden: boolean }[]; branches: { branchCode: string; status: string; docNo?: string; total: number }[]; missing: { assetCode: string; firstMissing: string; months: number }[];
}

export function DepreciationPage() {
  const qc = useQueryClient();
  const { can } = useAuth();
  const [period, setPeriod] = useState(thisMonth());
  const [override, setOverride] = useState<RegisterRow | null>(null);
  const [catchUp, setCatchUp] = useState(false);
  const run = useMutation({
    mutationFn: () => api.post<RunResult>('/api/v1/assets/depreciation', { period, catchUp }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['assets'] }); void qc.invalidateQueries({ queryKey: ['asset-register'] }); },
  });
  const mm = `${period.slice(5)}/${period.slice(0, 4)}`;
  const preview = useQuery({ queryKey: ['asset-register', 'month', period], queryFn: () => api.get<RegisterData>('/api/v1/assets/register', { from: `${period}-01`, to: lastDay(period) }) });
  return (
    <>
      <PageHeader title="Tính khấu hao, phân bổ" code="ACC31" subtitle="Khấu hao tài sản cố định, phân bổ công cụ dụng cụ và chi phí trả trước trong tháng; ghi sổ một chứng từ cho mỗi chi nhánh" helpKey="tai-san"
        actions={can('periods:lock') && <Button variant="primary" disabled={run.isPending} onClick={() => run.mutate()}>{run.isPending ? 'Đang tính…' : `Tính tháng ${mm}`}</Button>} />
      <Card>
                  <div className="filters">
                    <Field label="Tháng"><input type="month" className="input w-md" value={period} onChange={(e) => e.target.value && setPeriod(e.target.value)} /></Field>
                    <label className="checkbox" style={{ marginBottom: 8 }} title="Thẻ còn tháng trước chưa trích (thường do chuyển sổ): tính từng tháng thiếu và ghi dồn vào tháng này"><input type="checkbox" checked={catchUp} onChange={(e) => setCatchUp(e.target.checked)} /> Dồn các tháng chưa trích vào tháng này</label>
                  </div>
                  <div className="card-body" style={{ paddingTop: 8, paddingBottom: 8 }}>
                    <p className="muted" style={{ margin: 0 }}>
                      Đường thẳng: mức tháng = giá trị tính khấu hao ÷ số tháng; tháng đầu, tháng ghi giảm tính theo số ngày; tháng cuối trích nốt phần còn lại; làm tròn đồng. Ghi sổ ngày cuối tháng:
                      <b> Nợ TK chi phí / Có TK hao mòn (214x) hoặc chờ phân bổ (242x)</b>, chia theo dòng phân bổ của thẻ, ghi vào sổ nhật ký chung.
                      Tính lại bao nhiêu lần cũng được: bút toán cũ tự ghi số âm. <b>Bấm một dòng để sửa tay số trích của tháng</b> (kèm lý do), rồi tính lại.
                      Thứ tự cuối tháng: <b>tính giá vốn → tính khấu hao, phân bổ → kết chuyển → khoá sổ</b>.
                    </p>
                  </div>
                  <ErrorBox error={run.error ? errorText(run.error) : preview.error ? errorText(preview.error) : null} />
                  {run.data && (
                    <div className="card-body">
                      {[run.data].map((b) => (
                        <div key="kq" style={{ marginBottom: 8 }}>
                          Đã ghi sổ: {b.items.length} thẻ · tổng trích <b>{money(b.total)}</b>
                          {b.items.some((i) => i.overridden) && <span className="muted"> · {b.items.filter((i) => i.overridden).length} thẻ sửa tay</span>}
                          {b.catchUpTotal > 0 && <span> · trong đó trích bổ sung các tháng chưa trích của {b.catchUpAssets} thẻ: <b>{money(b.catchUpTotal)}</b></span>}
                          {b.branches.length > 0 && <span className="muted"> ({b.branches.map((x) => `${x.branchCode}: ${money(x.total)}`).join('; ')})</span>}
                          {b.missing.length > 0 && <Alert tone="warn" style={{ marginTop: 6 }}>Có {b.missing.length} thẻ còn tháng trước chưa trích (ví dụ {b.missing.slice(0, 3).map((m) => `${m.assetCode}: ${m.months} tháng từ ${m.firstMissing.slice(5)}/${m.firstMissing.slice(0, 4)}`).join(', ')}). Tính lần lượt các tháng đó, hoặc đánh dấu "Dồn các tháng chưa trích vào tháng này" rồi tính lại.</Alert>}
                        </div>
                      ))}
                    </div>
                  )}
                  {preview.isLoading ? <Loading /> : !preview.data?.rows.length ? <Empty text="Chưa có thẻ tài sản nào đang trích trong tháng này" /> : (
                    <RegisterGrid data={preview.data} storageKey="acc31" onRowClick={can('periods:lock') ? setOverride : undefined} />
                  )}
                </Card>
      {override && <OverrideDialog row={override} period={period} onClose={() => setOverride(null)} />}
    </>
  );
}

function OverrideDialog({ row, period, onClose }: { row: RegisterRow; period: string; onClose: () => void }) {
  const qc = useQueryClient();
  const [amount, setAmount] = useState(row.overridden ? money(row.charge) : '');
  const [reason, setReason] = useState('');
  const save = useMutation({
    mutationFn: (clear: boolean) => api.put(`/api/v1/assets/${encodeURIComponent(row.code)}/override`, { period, amount: clear ? null : parseMoney(amount) ?? 0, reason }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['asset-register'] }); onClose(); },
  });
  return (
    <Modal title={`Sửa tay số trích tháng ${period.slice(5)}/${period.slice(0, 4)} — ${row.code}`} onClose={onClose}
      footer={<>
        {row.overridden && <Button style={{ marginRight: 'auto' }} disabled={save.isPending} onClick={() => save.mutate(true)}>Bỏ sửa tay</Button>}
        <Button onClick={onClose}>Đóng</Button>
        <Button variant="primary" disabled={save.isPending || amount === '' || !reason.trim()} onClick={() => save.mutate(false)}>Ghi</Button>
      </>}>
      <div className="full">{row.name} · số đang tính: <b>{money(row.charge)}</b></div>
      <Field label="Số trích tháng này"><input className="input num" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus /></Field>
      <Field label="Lý do (*)" full><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ví dụ: tài sản tạm dừng sửa chữa nửa tháng" /></Field>
      <div className="full muted">Ghi xong bấm "Tính tháng" lại để áp dụng.</div>
      <ErrorBox error={save.error ? errorText(save.error) : null} />
    </Modal>
  );
}
