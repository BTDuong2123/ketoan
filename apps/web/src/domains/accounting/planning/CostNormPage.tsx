/** Định mức chi phí. */
import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Plus, Trash2 } from 'lucide-react';
import { api, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { money } from '@/lib/format';
import { PageHeader } from '@/components/PageHeader';
import { DataGrid, type Column } from '@/components/DataGrid';
import { ErrorBox, Field, Loading, Card, Button, Tab, Tabs, Alert } from '@/components/ui';
import { useBranches, BranchPicker } from '@/components/filters';
import { ListPicker } from '@/components/pickers';
import { useCostItems, useDepartments, thisMonth, parseMoney, mm } from './planning-common';

/* ================================================================== KH02 */

interface Norm { id: string; branchCode: string | null; departmentCode: string | null; costItemCode: string; amount: number; note: string }

interface NormRow { branchCode: string; departmentCode: string; departmentName: string; costItemCode: string; costItemName: string; norm: number | null; actual: number; diff: number | null; pct: number | null; over: boolean }
type Draft = { branchCode: string; departmentCode: string; costItemCode: string; amount: string; note: string };

export function CostNormPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const editable = can('catalog:write');
  const { data: branches = [] } = useBranches();
  const { data: items = [] } = useCostItems();
  const { data: departments = [] } = useDepartments();
  const [tab, setTab] = useState<'norms' | 'compare'>('norms');
  const [period, setPeriod] = useState(thisMonth());
  const [to, setTo] = useState(thisMonth());
  const [account, setAccount] = useState('64');
  const [onlyOver, setOnlyOver] = useState(false);
  const [draft, setDraft] = useState<Draft[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['cost-norms', period], queryFn: () => api.get<Norm[]>('/api/v1/cost-norms', { period }), enabled: tab === 'norms' });
  const vs = useQuery({ queryKey: ['cost-vs-norm', period, to, account], queryFn: () => api.get<{ rows: NormRow[] }>('/api/v1/reports/cost-vs-norm', { from: period, to, account }), enabled: tab === 'compare' });
  useEffect(() => { if (q.data) setDraft(q.data.map((n) => ({ branchCode: n.branchCode ?? '', departmentCode: n.departmentCode ?? '', costItemCode: n.costItemCode, amount: money(n.amount), note: n.note }))); }, [q.data]);
  const setRow = (i: number, p: Partial<Draft>) => setDraft((d) => d.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const save = useMutation({
    mutationFn: () => {
      // Dòng bị xoá khỏi bảng: gửi số tiền 0 để bỏ định mức.
      const keep = new Set(draft.map((d) => `${d.branchCode}|${d.departmentCode}|${d.costItemCode}`));
      const removed = (q.data ?? []).filter((n) => !keep.has(`${n.branchCode ?? ''}|${n.departmentCode ?? ''}|${n.costItemCode}`)).map((n) => ({ branchCode: n.branchCode, departmentCode: n.departmentCode, costItemCode: n.costItemCode, amount: 0, note: '' }));
      const missing = draft.findIndex((d) => !d.costItemCode && parseMoney(d.amount) > 0);
      if (missing >= 0) throw new Error(`Dòng ${missing + 1}: chưa chọn khoản mục`);
      const items = [...draft.filter((d) => d.costItemCode).map((d) => ({ branchCode: d.branchCode || null, departmentCode: d.departmentCode || null, costItemCode: d.costItemCode, amount: parseMoney(d.amount), note: d.note })), ...removed];
      if (!items.length) throw new Error('Chưa có dòng định mức nào: bấm "Thêm dòng", chọn khoản mục và nhập số tiền rồi mới Ghi');
      return api.put<{ saved: number; removed: number }>('/api/v1/cost-norms', { period, items });
    },
    onSuccess: (r) => { setMsg(`Đã ghi ${r.saved} định mức${r.removed ? `, bỏ ${r.removed}` : ''}.`); void qc.invalidateQueries({ queryKey: ['cost-norms'] }); void qc.invalidateQueries({ queryKey: ['cost-vs-norm'] }); },
  });
  const copy = useMutation({
    mutationFn: (months: string[]) => api.post<{ copied: number; months: number }>('/api/v1/cost-norms/copy', { from: period, to: months }),
    onSuccess: (r) => { setMsg(`Đã chép ${r.copied} định mức sang ${r.months} tháng.`); void qc.invalidateQueries({ queryKey: ['cost-norms'] }); },
  });
  const askCopy = () => {
    const n = Number(window.prompt('Chép định mức tháng này sang bao nhiêu tháng tiếp theo? (ghi đè định mức đã có của các tháng đó)', '11'));
    if (!n || n < 1 || n > 36) return;
    const months: string[] = [];
    const d = new Date(Date.parse(`${period}-01T00:00:00Z`));
    for (let i = 0; i < n; i++) { d.setUTCMonth(d.getUTCMonth() + 1); months.push(d.toISOString().slice(0, 7)); }
    copy.mutate(months);
  };
  const vsRows = (vs.data?.rows ?? []).filter((r) => !onlyOver || r.over);
  const vsCols = useMemo<Column<NormRow>[]>(() => [
    { key: 'branchCode', header: 'Chi nhánh', type: 'code', value: (r) => r.branchCode || '(cả công ty)', width: 110 },
    { key: 'departmentCode', header: 'Bộ phận', value: (r) => (r.departmentCode ? `${r.departmentCode} — ${r.departmentName}` : ''), width: 170 },
    { key: 'costItemCode', header: 'Khoản mục', type: 'code', width: 110 },
    { key: 'costItemName', header: 'Tên khoản mục', width: 200 },
    { key: 'norm', header: 'Định mức', type: 'money', sum: true },
    { key: 'actual', header: 'Thực tế', type: 'money', sum: true },
    { key: 'diff', header: 'Vượt (+) / tiết kiệm (−)', type: 'money', sum: true, render: (r) => (r.diff === null ? <span className="muted">chưa có định mức</span> : <span className={r.over ? 'text-bad' : ''}>{money(r.diff, { blankZero: false })}</span>) },
    { key: 'pct', header: '% định mức', type: 'number', value: (r) => r.pct ?? null, render: (r) => (r.pct === null ? '' : <span className={r.over ? 'text-bad' : ''}>{r.pct}%</span>) },
  ], []);
  return (
    <>
      <PageHeader title="Định mức chi phí" code="KH02" subtitle="Định mức chi phí theo tháng × chi nhánh × bộ phận × khoản mục; so với chi phí thực tế, xem khoản vượt định mức" helpKey="financial-planning" />
      {msg && <Alert tone="ok" style={{ marginBottom: 12 }}>{msg}</Alert>}
      <Card>
                  <Tabs>
                                  <Tab active={tab === 'norms'} onClick={() => setTab('norms')}>Khai định mức</Tab>
                                  <Tab active={tab === 'compare'} onClick={() => setTab('compare')}>Thực tế so định mức</Tab>
                                </Tabs>
                  <div className="filters">
                    <Field label={tab === 'norms' ? 'Tháng' : 'Từ tháng'}><input type="month" className="input" value={period} onChange={(e) => setPeriod(e.target.value)} /></Field>
                    {tab === 'compare' && (
                      <>
                        <Field label="Đến tháng"><input type="month" className="input" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
                        <Field label="Tài khoản chi phí"><select className="select input" value={account} onChange={(e) => setAccount(e.target.value)}><option value="64">641, 642 (bán hàng, quản lý)</option><option value="641">641 chi phí bán hàng</option><option value="642">642 chi phí quản lý</option><option value="6">Mọi tài khoản đầu 6</option></select></Field>
                        <label className="checkbox" style={{ alignSelf: 'flex-end', height: 34 }}><input type="checkbox" checked={onlyOver} onChange={(e) => setOnlyOver(e.target.checked)} /> Chỉ khoản vượt định mức</label>
                      </>
                    )}
                  </div>
                  <div style={{ padding: '0 16px 16px' }}>
                    <ErrorBox error={q.error ? errorText(q.error) : vs.error ? errorText(vs.error) : save.error ? errorText(save.error) : copy.error ? errorText(copy.error) : null} />
                    {tab === 'norms' ? (q.isLoading ? <Loading /> : (
                      <>
                        <table className="grid">
                          <thead><tr><th>Chi nhánh</th><th>Bộ phận</th><th>Khoản mục</th><th className="num">Định mức tháng</th><th>Ghi chú</th><th /></tr></thead>
                          <tbody>
                            {draft.map((d, i) => (
                              <tr key={i}>
                                <td><BranchPicker value={d.branchCode} disabled={!editable} onChange={(c) => setRow(i, { branchCode: c })} placeholder="(cả công ty)" /></td>
                                <td><ListPicker items={departments.filter((x) => x.isActive || x.code === d.departmentCode).map((x) => ({ code: x.code, name: x.name }))} value={d.departmentCode} disabled={!editable} onChange={(departmentCode) => setRow(i, { departmentCode })} placeholder="(mọi bộ phận)" /></td>
                                <td style={{ minWidth: 220 }}><ListPicker items={items.filter((x) => x.isActive || x.code === d.costItemCode)} value={d.costItemCode} onChange={(costItemCode) => setRow(i, { costItemCode })} placeholder="Chọn khoản mục" /></td>
                                <td><input className="input num" style={{ width: 150 }} value={d.amount} disabled={!editable} onChange={(e) => setRow(i, { amount: e.target.value })} onBlur={() => setRow(i, { amount: money(parseMoney(d.amount)) })} /></td>
                                <td><input className="input" value={d.note} disabled={!editable} onChange={(e) => setRow(i, { note: e.target.value })} /></td>
                                <td>{editable && <Button size="sm" title="Bỏ dòng" onClick={() => setDraft((x) => x.filter((_, j) => j !== i))}><Trash2 size={14} /></Button>}</td>
                              </tr>
                            ))}
                            {!draft.length && <tr><td colSpan={6} className="muted">Tháng {mm(period)} chưa có định mức.</td></tr>}
                          </tbody>
                        </table>
                        {editable && (
                          <div className="row" style={{ gap: 8, marginTop: 8 }}>
                            <Button size="sm" onClick={() => setDraft((d) => [...d, { branchCode: '', departmentCode: '', costItemCode: '', amount: '', note: '' }])}><Plus size={14} /> Thêm dòng</Button>
                            <Button variant="primary" disabled={save.isPending} onClick={() => save.mutate()}>Ghi định mức tháng {mm(period)}</Button>
                            <Button disabled={copy.isPending || !(q.data ?? []).length} onClick={askCopy}><Copy size={16} /> Chép sang các tháng sau</Button>
                          </div>
                        )}
                        <div className="muted" style={{ marginTop: 8 }}>Định mức "cả công ty" so với tổng chi phí khoản mục đó ở mọi chi nhánh; "mọi bộ phận" so với tổng mọi bộ phận. Chi phí thực tế lấy theo khoản mục, bộ phận gắn trên dòng phiếu.</div>
                      </>
                    )) : vs.isLoading ? <Loading /> : (
                      <DataGrid storageKey="kh02-vs" rows={vsRows} rowKey={(r) => `${r.branchCode}|${r.departmentCode}|${r.costItemCode}`} columns={vsCols} exportName={`dinh-muc-chi-phi-${period}-${to}`} exportTitle={`Chi phí thực tế so định mức từ ${mm(period)} đến ${mm(to)}`} />
                    )}
                  </div>
                </Card>
    </>
  );
}
