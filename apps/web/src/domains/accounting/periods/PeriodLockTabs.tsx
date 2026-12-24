/** Kỳ kế toán: các thẻ danh sách khoá, nhật ký, khoá theo ngày. */
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarPlus, Lock, Unlock } from 'lucide-react';
import { DOC_TYPE_LABELS } from '@ketoan/contracts';
import { api, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { date, dateTime } from '@/lib/format';
import { BranchSelect } from '@/components/filters';
import { Empty, ErrorBox, Field, Loading, Modal, Button, Badge, Alert } from '@/components/ui';
import { type Period, typeLabel, ALL_TYPES, type LockEvent } from './periods-common';

/* ----------------------------------------------------------------------------------------------- */

export function ListTab({ year }: { year: number }) {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [locking, setLocking] = useState(false);
  const q = useQuery({ queryKey: ['periods', year], queryFn: () => api.get<Period[]>('/api/v1/periods', { year }) });
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['periods'] }); void qc.invalidateQueries({ queryKey: ['lock-grid'] }); void qc.invalidateQueries({ queryKey: ['lock-events'] }); };
  const unlock = useMutation({ mutationFn: (a: { id: string; reason: string }) => api.delete(`/api/v1/periods/locks/${a.id}?reason=${encodeURIComponent(a.reason)}`), onSuccess: refresh });
  const create = useMutation({ mutationFn: () => api.post('/api/v1/periods', { year }), onSuccess: refresh });
  const askUnlock = (id: string) => {
    const reason = window.prompt('Lý do mở khoá (bắt buộc):');
    if (reason && reason.trim().length >= 3) unlock.mutate({ id, reason: reason.trim() });
    else if (reason !== null) window.alert('Cần ghi lý do ít nhất 3 ký tự.');
  };
  return (
    <div style={{ padding: '0 16px 16px' }}>
      {can('periods:lock') && (
        <div className="row" style={{ gap: 8, marginBottom: 10 }}>
          <Button disabled={create.isPending} onClick={() => window.confirm(`Khai đủ 12 kỳ kế toán của năm ${year}?`) && create.mutate()}><CalendarPlus size={16} /> Khai kỳ năm {year}</Button>
          <Button onClick={() => setLocking(true)}><Lock size={16} /> Khoá chung</Button>
        </div>
      )}
      <ErrorBox error={q.error ? errorText(q.error) : unlock.error ? errorText(unlock.error) : create.error ? errorText(create.error) : null} />
      {q.isLoading ? <Loading /> : !q.data?.length ? <Empty text="Chưa có kỳ nào trong năm này" /> : (
        <table className="grid">
          <thead><tr><th>Kỳ</th><th>Từ ngày</th><th>Đến ngày</th><th>Khoá sổ</th></tr></thead>
          <tbody>
            {q.data.map((p) => {
              const general = p.locks.filter((l) => !l.branch || l.docType === '*');
              const cells = p.locks.length - general.length;
              return (
                <tr key={p.id}>
                  <td>Tháng {p.month}/{p.year}</td><td>{date(p.startDate)}</td><td>{date(p.endDate)}</td>
                  <td>
                    {p.locks.length === 0 && <Badge tone="ok">Đang mở</Badge>}
                    {cells > 0 && <div className="row" style={{ marginBottom: 4 }}><Badge tone="warn">Đã khoá</Badge><span>{cells} ô (chi nhánh × loại chứng từ) — xem ở tab "Đóng / mở kỳ"</span></div>}
                    {general.map((l) => (
                      <div key={l.id} className="row" style={{ marginBottom: 4 }}>
                        <Badge tone="warn">Khoá chung</Badge>
                        <span>{l.branch ?? 'mọi chi nhánh'} · {typeLabel(l.docType)}</span>
                        <span className="muted">{l.lockedBy} · {dateTime(l.lockedAt)}</span>
                        {can('periods:lock') && <Button size="sm" onClick={() => askUnlock(l.id)}><Unlock size={14} /> Mở khoá</Button>}
                      </div>
                    ))}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {locking && <LockForm initial={{ year, month: new Date().getMonth() + 1 }} onClose={() => setLocking(false)} onDone={refresh} />}
    </div>
  );
}

function LockForm({ initial, onClose, onDone }: { initial: { year: number; month: number }; onClose: () => void; onDone: () => void }) {
  const [v, setV] = useState({ ...initial, branchCode: '', docType: '*' });
  const save = useMutation({
    mutationFn: () => api.post('/api/v1/periods/locks', { ...v, branchCode: v.branchCode || undefined }),
    onSuccess: () => { onDone(); onClose(); },
  });
  return (
    <Modal title="Khoá chung" onClose={onClose}
      footer={<><Button onClick={onClose}>Đóng</Button><Button variant="primary" disabled={save.isPending} onClick={() => save.mutate()}>Khoá</Button></>}>
      <div className="full muted">Khoá chung áp cho mọi chi nhánh và/hoặc mọi loại chứng từ, kể cả chi nhánh mở sau này.</div>
      <Field label="Tháng"><input className="input" type="number" min={1} max={12} value={v.month} onChange={(e) => setV({ ...v, month: Number(e.target.value) })} /></Field>
      <Field label="Năm"><input className="input" type="number" value={v.year} onChange={(e) => setV({ ...v, year: Number(e.target.value) })} /></Field>
      <Field label="Loại chứng từ"><select className="select input" value={v.docType} onChange={(e) => setV({ ...v, docType: e.target.value })}><option value="*">Mọi loại</option>{ALL_TYPES.map((t) => <option key={t} value={t}>{DOC_TYPE_LABELS[t]}</option>)}</select></Field>
      <div className="full"><BranchSelect multiple={false} value={v.branchCode} onChange={(branchCode) => setV({ ...v, branchCode })} label="Chi nhánh (trống = mọi chi nhánh)" /></div>
      {save.error && <Alert tone="bad" className="full">{errorText(save.error)}</Alert>}
    </Modal>
  );
}

/* ----------------------------------------------------------------------------------------------- */

export function LogTab({ year, month }: { year: number; month: number }) {
  const q = useQuery({ queryKey: ['lock-events', year, month], queryFn: () => api.get<LockEvent[]>('/api/v1/periods/lock-events', { year, month }) });
  return (
    <div style={{ padding: '0 16px 16px' }}>
      <ErrorBox error={q.error ? errorText(q.error) : null} />
      {q.isLoading ? <Loading /> : !q.data?.length ? <Empty text="Chưa có lần khoá / mở nào trong tháng này" /> : (
        <div className="table-wrap">
          <table className="grid">
            <thead><tr><th>Lúc</th><th>Người làm</th><th>Việc</th><th>Kỳ</th><th>Chi nhánh</th><th>Loại chứng từ</th><th>Lý do</th></tr></thead>
            <tbody>
              {q.data.map((e) => (
                <tr key={e.id}>
                  <td>{dateTime(e.createdAt)}</td><td>{e.actorName}</td>
                  <td>{e.action === 'lock' ? <Badge tone="warn">Khoá</Badge> : <Badge tone="ok">Mở khoá</Badge>}</td>
                  <td>{e.period}</td><td>{e.branch ?? 'mọi chi nhánh'}</td><td>{typeLabel(e.docType)}</td><td>{e.reason ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/* ----------------------------------------------------------------------------------------------- */

interface DataLock { lockUntil: string | null; editWithinDays: number; todayOnly: boolean; noCancelForAccountant: boolean; today: string; bypass: boolean }

export function DateLockTab() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const editable = can('settings:write');
  const q = useQuery({ queryKey: ['data-lock'], queryFn: () => api.get<DataLock>('/api/v1/settings/data-lock') });
  const [v, setV] = useState<DataLock | null>(null);
  const [saved, setSaved] = useState(false);
  useEffect(() => { if (q.data) setV(q.data); }, [q.data]);
  const set = (p: Partial<DataLock>) => { setSaved(false); setV((x) => (x ? { ...x, ...p } : x)); };
  const save = useMutation({
    mutationFn: () => api.put<DataLock>('/api/v1/settings/data-lock', { lockUntil: v!.lockUntil || null, editWithinDays: v!.editWithinDays, todayOnly: v!.todayOnly, noCancelForAccountant: v!.noCancelForAccountant }),
    onSuccess: () => { setSaved(true); void qc.invalidateQueries({ queryKey: ['data-lock'] }); },
  });
  return (
    <div style={{ padding: 16 }}>
      <div className="muted" style={{ marginBottom: 12 }}>
        Các luật dưới đây chặn kế toán viên. Chủ đơn vị, kế toán trưởng và chứng từ gửi sang qua khoá API không bị chặn; khoá kỳ ở tab "Đóng / mở kỳ" vẫn áp cho mọi người.
      </div>
      <ErrorBox error={q.error ? errorText(q.error) : save.error ? errorText(save.error) : null} />
      {!v ? <Loading /> : (
        <div className="form-grid">
          <Field label="Khoá dữ liệu đến ngày" hint="Chứng từ có ngày đến hết ngày này thì không lập, sửa, huỷ được. Bỏ trống = không khoá">
            <input type="date" className="input" value={v.lockUntil ?? ''} disabled={!editable} onChange={(e) => set({ lockUntil: e.target.value || null })} />
          </Field>
          <Field label="Chỉ sửa chứng từ trong (ngày)" hint="Chỉ lập, sửa, huỷ chứng từ có ngày trong số ngày gần nhất này. 0 = không giới hạn">
            <input className="input num" inputMode="numeric" value={v.editWithinDays} disabled={!editable} onChange={(e) => set({ editWithinDays: Math.max(0, Number(e.target.value.replace(/\D/g, '')) || 0) })} />
          </Field>
          <Field label="Ngày chứng từ" full>
            <label className="checkbox"><input type="checkbox" checked={v.todayOnly} disabled={!editable} onChange={(e) => set({ todayOnly: e.target.checked })} /> Kế toán viên chỉ được lập, sửa phiếu đúng ngày hôm nay (không lập phiếu ngày quá khứ hay tương lai)</label>
          </Field>
          <Field label="Huỷ phiếu" full>
            <label className="checkbox"><input type="checkbox" checked={v.noCancelForAccountant} disabled={!editable} onChange={(e) => set({ noCancelForAccountant: e.target.checked })} /> Kế toán viên không được huỷ phiếu (vẫn sửa được); huỷ phiếu cần kế toán trưởng</label>
          </Field>
          {editable && (
            <div className="full row" style={{ gap: 10 }}>
              <Button variant="primary" disabled={save.isPending} onClick={() => save.mutate()}>Ghi</Button>
              {saved && <span className="muted">Đã ghi.</span>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
