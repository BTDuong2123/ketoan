/** Kỳ kế toán: thẻ lưới đóng / mở kỳ. */
import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Lock } from 'lucide-react';
import { DOC_TYPE_GROUPS, DOC_TYPE_LABELS } from '@ketoan/contracts';
import { api, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Empty, ErrorBox, Field, Loading, Modal, Money, Button, Badge, Alert } from '@/components/ui';
import { type Grid, type CheckItem, type LockRow, ALL_TYPES, shortList, typeLabel } from './periods-common';

/* ----------------------------------------------------------------------------------------------- */

export function GridTab({ year, month }: { year: number; month: number }) {
  const { can } = useAuth();
  const qc = useQueryClient();
  const editable = can('periods:lock');
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState<Map<string, boolean>>(new Map());
  const [asking, setAsking] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['lock-grid', year, month], queryFn: () => api.get<Grid>('/api/v1/periods/lock-grid', { year, month }) });
  const check = useQuery({ queryKey: ['period-check', year, month], queryFn: () => api.get<CheckItem[]>('/api/v1/periods/check', { year, month }) });

  // Khoá theo ô (chi nhánh + loại cụ thể) và khoá chung (mọi chi nhánh và/hoặc mọi loại).
  const { exact, general } = useMemo(() => {
    const exact = new Set<string>();
    const general: LockRow[] = [];
    for (const l of q.data?.locks ?? []) {
      if (l.branch && l.docType !== '*') exact.add(`${l.branch}|${l.docType}`);
      else general.push(l);
    }
    return { exact, general };
  }, [q.data]);
  useEffect(() => { setDraft(new Map()); setDone(null); }, [q.data]);

  const coveredByGeneral = (branch: string, type: string) =>
    general.find((l) => (l.branch === null || l.branch === branch) && (l.docType === '*' || l.docType === type));
  const key = (b: string, t: string) => `${b}|${t}`;
  const value = (b: string, t: string) => draft.get(key(b, t)) ?? exact.has(key(b, t));
  const branches = (q.data?.branches ?? []).filter((b) => {
    const s = search.trim().toLowerCase();
    return !s || b.code.toLowerCase().includes(s) || b.name.toLowerCase().includes(s);
  });

  const setMany = (cells: [string, string][], v: boolean) => setDraft((d) => {
    const n = new Map(d);
    for (const [b, t] of cells) {
      if (coveredByGeneral(b, t)) continue;
      if (exact.has(key(b, t)) === v) n.delete(key(b, t)); else n.set(key(b, t), v);
    }
    return n;
  });
  const toggleRow = (b: string) => { const all = ALL_TYPES.every((t) => value(b, t)); setMany(ALL_TYPES.map((t) => [b, t]), !all); };
  const toggleCol = (t: string) => { const all = branches.every((b) => value(b.code, t)); setMany(branches.map((b) => [b.code, t]), !all); };
  const closeAll = () => setMany(branches.flatMap((b) => ALL_TYPES.map((t) => [b.code, t] as [string, string])), true);

  const changes = [...draft.entries()].map(([k, locked]) => { const [branchCode, docType] = k.split('|'); return { branchCode: branchCode!, docType: docType!, locked }; });
  const unlocks = changes.filter((c) => !c.locked).length;
  const save = useMutation({
    mutationFn: (reason: string) => api.put<{ locked: number; unlocked: number }>('/api/v1/periods/locks', { year, month, changes, reason }),
    onSuccess: (r) => {
      setAsking(false);
      setDone(`Đã khoá ${r.locked} ô, mở ${r.unlocked} ô.`);
      void qc.invalidateQueries({ queryKey: ['lock-grid'] });
      void qc.invalidateQueries({ queryKey: ['periods'] });
      void qc.invalidateQueries({ queryKey: ['lock-events'] });
    },
  });
  const warnings = (check.data ?? []).filter((c) => c.count > 0);

  return (
    <div style={{ padding: '0 16px 16px' }}>
      <div className="row" style={{ gap: 12, flexWrap: 'wrap', marginBottom: 10 }}>
        <Field label="Tìm chi nhánh"><input className="input" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Mã hoặc tên" /></Field>
        {editable && (
          <>
            <div className="row" style={{ gap: 8, alignSelf: 'flex-end' }}>
              <Button onClick={closeAll} title="Tick mọi ô của các chi nhánh đang hiện, rồi bấm Ghi">
                                          <Lock size={16} /> Đóng kỳ
                                        </Button>
              <Button disabled={!changes.length} onClick={() => setDraft(new Map())}>Bỏ thay đổi</Button>
              <Button variant="primary" disabled={!changes.length || save.isPending} onClick={() => (unlocks ? setAsking(true) : save.mutate(''))}>Ghi{changes.length ? ` (${changes.length} ô)` : ''}</Button>
            </div>
          </>
        )}
      </div>

      <div style={{ border: '1px solid var(--line)', borderRadius: 6, padding: '8px 12px', marginBottom: 10 }}>
        <b>Bảng kiểm trước khi khoá tháng {month}/{year}</b>
        {check.isLoading ? <Loading /> : check.error ? <ErrorBox error={errorText(check.error)} /> : !warnings.length ? (
          <div className="muted" style={{ marginTop: 4 }}>Không có vấn đề nào cần xử lý.</div>
        ) : (
          <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
            {warnings.map((w) => (
              <li key={w.key}>
                <span className="text-bad">{w.label}: {w.count}</span>
                {w.amount ? <> · <Money value={w.amount} /></> : null}
                {w.detail ? <span className="muted" title={w.detail}> ({shortList(w.detail)})</span> : null}
                {' '}<a href={w.link}>Xem</a>
              </li>
            ))}
          </ul>
        )}
      </div>

      {general.length > 0 && (
        <div className="alert" style={{ marginBottom: 10 }}>
          Đang có khoá chung: {general.map((l) => `${l.branch ?? 'mọi chi nhánh'} · ${typeLabel(l.docType)}`).join('; ')}. Các ô thuộc khoá chung không đổi được ở lưới; mở ở tab "Danh sách kỳ".
        </div>
      )}
      <ErrorBox error={q.error ? errorText(q.error) : save.error && !asking ? errorText(save.error) : null} />
      {done && <div className="muted" style={{ marginBottom: 8 }}>{done}</div>}

      {q.isLoading ? <Loading /> : !branches.length ? <Empty text="Không có chi nhánh" /> : (
        <div className="table-wrap" style={{ maxHeight: 'calc(100vh - 380px)' }}>
          <table className="grid" style={{ fontSize: 12 }}>
            <thead>
              <tr>
                <th rowSpan={2} style={{ minWidth: 180 }}>Chi nhánh</th>
                {DOC_TYPE_GROUPS.map((g) => <th key={g.label} colSpan={g.types.length} style={{ textAlign: 'center' }}>{g.label}</th>)}
              </tr>
              <tr>
                {ALL_TYPES.map((t) => (
                  <th key={t} style={{ textAlign: 'center', maxWidth: 76, whiteSpace: 'normal', fontWeight: 500, cursor: editable ? 'pointer' : undefined }}
                    title={editable ? 'Bấm để khoá / mở cả cột' : undefined} onClick={editable ? () => toggleCol(t) : undefined}>
                    {DOC_TYPE_LABELS[t]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {branches.map((b) => {
                const lockedCount = ALL_TYPES.filter((t) => value(b.code, t) || coveredByGeneral(b.code, t)).length;
                return (
                  <tr key={b.code}>
                    <td style={{ cursor: editable ? 'pointer' : undefined, whiteSpace: 'nowrap' }} title={editable ? 'Bấm để khoá / mở cả hàng' : undefined} onClick={editable ? () => toggleRow(b.code) : undefined}>
                      <span className="mono">{b.code}</span> <span className="muted">{b.name}</span>
                      {lockedCount === ALL_TYPES.length && <Badge tone="warn" style={{ marginLeft: 6 }}>Đã đóng</Badge>}
                    </td>
                    {ALL_TYPES.map((t) => {
                      const g = coveredByGeneral(b.code, t);
                      const changed = draft.has(key(b.code, t));
                      return (
                        <td key={t} style={{ textAlign: 'center', background: changed ? '#fff7e0' : undefined }}>
                          <input type="checkbox" checked={Boolean(g) || value(b.code, t)} disabled={!editable || Boolean(g)}
                            title={g ? `Khoá chung bởi ${g.lockedBy}` : undefined}
                            onChange={(e) => setMany([[b.code, t]], e.target.checked)} />
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {asking && <ReasonDialog count={unlocks} pending={save.isPending} error={save.error ? errorText(save.error) : null} onClose={() => setAsking(false)} onOk={(r) => save.mutate(r)} />}
    </div>
  );
}

function ReasonDialog({ count, pending, error, onClose, onOk }: { count: number; pending: boolean; error: string | null; onClose: () => void; onOk: (reason: string) => void }) {
  const [reason, setReason] = useState('');
  return (
    <Modal title="Lý do mở khoá" onClose={onClose}
      footer={<><Button onClick={onClose}>Huỷ</Button><Button variant="primary" disabled={pending || reason.trim().length < 3} onClick={() => onOk(reason.trim())}>Mở khoá</Button></>}>
      <Field label={`Mở khoá ${count} ô. Lý do (*)`} full hint="Ghi vào nhật ký khoá / mở, ví dụ: sửa hoá đơn ngày 12 theo yêu cầu kế toán trưởng">
        <textarea className="input" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
      </Field>
      {error && <Alert tone="bad" className="full">{error}</Alert>}
    </Modal>
  );
}
