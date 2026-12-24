/**
 * Kế hoạch tài chính (KH01): kế hoạch thu / chi theo tháng × chi nhánh, điền từ khoản công nợ đến hạn và lịch hợp đồng,
 * so với thực hiện. Định mức chi phí (KH02): khai định mức theo tháng × chi nhánh × khoản mục, chép sang tháng khác,
 * so chi phí thực tế. AlertsPanel: cảnh báo ở Tổng quan (công nợ quá hạn / sắp đến hạn, kỳ hợp đồng, hợp đồng sắp hết hạn).
 */
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, RefreshCw, Trash2 } from 'lucide-react';
import { api, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { money } from '@/lib/format';
import { PageHeader } from '@/components/PageHeader';
import { DataGrid, type Column } from '@/components/DataGrid';
import { ErrorBox, Field, Loading, Modal, useViewAgain, Card, Button, Tab, Tabs, Alert } from '@/components/ui';
import { useBranches, BranchPicker } from '@/components/filters';
import { ListPicker, PartnerPicker } from '@/components/pickers';
import { thisMonth, mm, useCostItems, parseMoney } from './planning-common';

export { CostNormPage } from './CostNormPage';
export { AlertsPanel } from './AlertsPanel';

/* ================================================================== KH01 */

interface Plan { id: string; period: string; branchCode: string | null; direction: 'in' | 'out'; costItemCode: string | null; partnerCode: string | null; partnerName: string | null; dueDate: string | null; description: string; amount: number; source: string; updatedBy: string }

interface VsRow { period: string; branchCode: string; planIn: number; planOut: number; actualIn: number; actualOut: number; planNet: number; actualNet: number; diffIn: number; diffOut: number }
const SOURCE: Record<string, string> = { manual: 'Nhập tay', debt: 'Khoản công nợ', contract: 'Lịch hợp đồng' };

export function CashPlanPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const editable = can('documents:write');
  const [tab, setTab] = useState<'plan' | 'compare'>('plan');
  const [from, setFrom] = useState(thisMonth());
  const [to, setTo] = useState(thisMonth());
  const [editing, setEditing] = useState<Partial<Plan> | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['cash-plans', from, to], queryFn: () => api.get<Plan[]>('/api/v1/cash-plans', { from, to }), enabled: tab === 'plan' });
  const vs = useQuery({ queryKey: ['cash-plan-vs', from, to], queryFn: () => api.get<{ rows: VsRow[] }>('/api/v1/reports/cash-plan-vs-actual', { from, to }), enabled: tab === 'compare' });
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['cash-plans'] }); void qc.invalidateQueries({ queryKey: ['cash-plan-vs'] }); };
  const fill = useMutation({
    mutationFn: async () => {
      const months: string[] = [];
      for (let p = from; p <= to; ) { months.push(p); const d = new Date(Date.parse(`${p}-01T00:00:00Z`)); d.setUTCMonth(d.getUTCMonth() + 1); p = d.toISOString().slice(0, 7); }
      let debts = 0; let contracts = 0;
      for (const period of months) { const r = await api.post<{ debts: number; contracts: number }>('/api/v1/cash-plans/fill', { period }); debts += r.debts; contracts += r.contracts; }
      return { debts, contracts };
    },
    onSuccess: (r) => { setMsg(`Đã điền ${r.debts} khoản công nợ đến hạn và ${r.contracts} kỳ thanh toán hợp đồng.`); refresh(); },
  });
  const del = useMutation({ mutationFn: (id: string) => api.delete(`/api/v1/cash-plans/${id}`), onSuccess: refresh });
  const rows = q.data ?? [];
  const sum = (d: 'in' | 'out') => rows.filter((r) => r.direction === d).reduce((s, r) => s + r.amount, 0);
  const columns: Column<Plan>[] = [
    { key: 'period', header: 'Tháng', value: (r) => mm(r.period), width: 80 },
    { key: 'direction', header: 'Thu / chi', value: (r) => (r.direction === 'in' ? 'Thu' : 'Chi'), width: 70 },
    { key: 'branchCode', header: 'Chi nhánh', type: 'code', value: (r) => r.branchCode ?? '(cả công ty)', width: 100 },
    { key: 'dueDate', header: 'Ngày dự kiến', type: 'date', width: 100 },
    { key: 'description', header: 'Nội dung', width: 280 },
    { key: 'partnerName', header: 'Đối tượng', width: 180 },
    { key: 'costItemCode', header: 'Khoản mục', type: 'code', width: 100 },
    { key: 'in', header: 'Dự kiến thu', type: 'money', sum: true, value: (r) => (r.direction === 'in' ? r.amount : 0) },
    { key: 'out', header: 'Dự kiến chi', type: 'money', sum: true, value: (r) => (r.direction === 'out' ? r.amount : 0) },
    { key: 'source', header: 'Nguồn', value: (r) => SOURCE[r.source] ?? r.source, width: 110 },
    ...(editable ? [{ key: 'del', header: '', width: 40, noFilter: true, noSort: true, render: (r: Plan) => <Button size="sm" title="Xoá dòng" onClick={(e) => { e.stopPropagation(); if (window.confirm('Xoá dòng kế hoạch này?')) del.mutate(r.id); }}><Trash2 size={14} /></Button> } as Column<Plan>] : []),
  ];
  const vsCols: Column<VsRow>[] = [
    { key: 'period', header: 'Tháng', value: (r) => mm(r.period), width: 80 },
    { key: 'branchCode', header: 'Chi nhánh', type: 'code', value: (r) => r.branchCode || '(cả công ty)', width: 110 },
    { key: 'planIn', header: 'Kế hoạch', band: 'Thu', type: 'money', sum: true },
    { key: 'actualIn', header: 'Thực hiện', band: 'Thu', type: 'money', sum: true },
    { key: 'diffIn', header: 'Chênh lệch', band: 'Thu', type: 'money', sum: true },
    { key: 'planOut', header: 'Kế hoạch', band: 'Chi', type: 'money', sum: true },
    { key: 'actualOut', header: 'Thực hiện', band: 'Chi', type: 'money', sum: true },
    { key: 'diffOut', header: 'Chênh lệch', band: 'Chi', type: 'money', sum: true },
    { key: 'planNet', header: 'Kế hoạch', band: 'Chênh thu – chi', type: 'money', sum: true },
    { key: 'actualNet', header: 'Thực hiện', band: 'Chênh thu – chi', type: 'money', sum: true },
  ];
  return (
    <>
      <PageHeader title="Kế hoạch thu chi" code="KH01" subtitle="Dự kiến thu – chi theo tháng, chi nhánh; điền từ công nợ đến hạn và lịch hợp đồng; so với tiền thực vào / ra" helpKey="ke-hoach-tai-chinh" />
      {msg && <Alert tone="ok" style={{ marginBottom: 12 }}>{msg}</Alert>}
      <Card>
                  <Tabs>
                                  <Tab active={tab === 'plan'} onClick={() => setTab('plan')}>Kế hoạch</Tab>
                                  <Tab active={tab === 'compare'} onClick={() => setTab('compare')}>So với thực hiện</Tab>
                                </Tabs>
                  <div className="filters">
                    <Field label="Từ tháng"><input type="month" className="input" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
                    <Field label="Đến tháng"><input type="month" className="input" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
                    {tab === 'plan' && editable && (
                      <div className="row" style={{ gap: 8, alignSelf: 'flex-end' }}>
                        <Button disabled={fill.isPending} title="Điền các khoản phải thu / phải trả còn nợ có hạn trong tháng và kỳ thanh toán hợp đồng chưa trả; điền lại thì cập nhật" onClick={() => fill.mutate()}><RefreshCw size={16} /> Điền từ công nợ, hợp đồng</Button>
                        <Button variant="primary" onClick={() => setEditing({ period: from, direction: 'out', amount: 0 })}><Plus size={16} /> Thêm dòng</Button>
                      </div>
                    )}
                  </div>
                  <div style={{ padding: '0 16px 16px' }}>
                    <ErrorBox error={q.error ? errorText(q.error) : vs.error ? errorText(vs.error) : fill.error ? errorText(fill.error) : del.error ? errorText(del.error) : null} />
                    {tab === 'plan' ? (
                      q.isLoading ? <Loading /> : (
                        <>
                          <div className="muted" style={{ marginBottom: 6 }}>Dự kiến thu <b>{money(sum('in'))}</b> · dự kiến chi <b>{money(sum('out'))}</b> · chênh <b>{money(sum('in') - sum('out'))}</b>. Bấm một dòng để sửa.</div>
                          <DataGrid storageKey="kh01" rows={rows} rowKey={(r) => r.id} columns={columns} onRowClick={editable ? (r) => setEditing(r) : undefined} exportName={`ke-hoach-thu-chi-${from}-${to}`} />
                        </>
                      )
                    ) : vs.isLoading ? <Loading /> : (
                      <>
                        <div className="muted" style={{ marginBottom: 6 }}>Thực hiện = tiền vào / ra tài khoản 111, 112, 113, không tính chuyển tiền nội bộ. Kế hoạch "cả công ty" (lịch hợp đồng không gắn chi nhánh) đứng riêng một dòng.</div>
                        <DataGrid storageKey="kh01-vs" rows={vs.data?.rows ?? []} rowKey={(r) => `${r.period}|${r.branchCode}`} columns={vsCols} exportName={`thu-chi-ke-hoach-thuc-hien-${from}-${to}`} />
                      </>
                    )}
                  </div>
                </Card>
      {editing && <PlanDialog value={editing} onClose={() => setEditing(null)} onSaved={(stay) => { if (!stay) setEditing(null); refresh(); }} />}
    </>
  );
}

function PlanDialog({ value, onClose, onSaved }: { value: Partial<Plan>; onClose: () => void; onSaved: (stay: boolean) => void }) {
  const { data: branches = [] } = useBranches();
  const { data: items = [] } = useCostItems();
  const [v, setV] = useState({ period: value.period ?? thisMonth(), branchCode: value.branchCode ?? '', direction: value.direction ?? 'out', costItemCode: value.costItemCode ?? '', partnerCode: value.partnerCode ?? '', dueDate: value.dueDate ?? '', description: value.description ?? '', amount: value.amount ? money(value.amount) : '' });
  const set = (p: Partial<typeof v>) => setV((x) => ({ ...x, ...p }));
  const viewAgain = useViewAgain();
  const save = useMutation({
    mutationFn: () => {
      const body = { period: v.period, branchCode: v.branchCode || null, direction: v.direction, costItemCode: v.costItemCode || null, partnerCode: v.partnerCode || null, dueDate: v.dueDate || null, description: v.description, amount: parseMoney(v.amount) };
      return value.id ? api.patch(`/api/v1/cash-plans/${value.id}`, body) : api.post('/api/v1/cash-plans', body);
    },
    // Sửa dòng đã có rồi Ghi: ở lại hộp thoại, quay về chế độ xem.
    onSuccess: () => { onSaved(Boolean(value.id)); if (value.id) viewAgain[1](); },
  });
  return (
    <Modal viewAgain={viewAgain} viewFirst={Boolean(value.id)} title={value.id ? 'Sửa dòng kế hoạch' : 'Thêm dòng kế hoạch'} onClose={onClose}
      footer={<><Button onClick={onClose}>Đóng</Button><Button variant="primary" disabled={save.isPending || !v.period} onClick={() => save.mutate()}>Ghi</Button></>}>
      {value.source && value.source !== 'manual' && <Alert tone="warn" className="full">Dòng điền từ {SOURCE[value.source]?.toLowerCase()}: bấm "Điền từ công nợ, hợp đồng" lần sau sẽ ghi đè số tiền, ngày.</Alert>}
      <Field label="Tháng"><input type="month" className="input" value={v.period} onChange={(e) => set({ period: e.target.value })} /></Field>
      <Field label="Thu / chi"><select className="select input" value={v.direction} onChange={(e) => set({ direction: e.target.value as 'in' | 'out' })}><option value="in">Thu</option><option value="out">Chi</option></select></Field>
      <Field label="Chi nhánh"><BranchPicker activeOnly value={v.branchCode} onChange={(c) => set({ branchCode: c })} placeholder="(cả công ty)" /></Field>
      <Field label="Ngày dự kiến"><input type="date" className="input" value={v.dueDate} onChange={(e) => set({ dueDate: e.target.value })} /></Field>
      <Field label="Khoản mục"><ListPicker items={items.filter((d) => d.isActive || d.code === v.costItemCode)} value={v.costItemCode} onChange={(costItemCode) => set({ costItemCode })} placeholder="Không bắt buộc" /></Field>
      <Field label="Đối tượng"><PartnerPicker activeOnly value={v.partnerCode} onChange={(partnerCode) => set({ partnerCode })} placeholder="Không bắt buộc" /></Field>
      <Field label="Nội dung" full><input className="input" value={v.description} onChange={(e) => set({ description: e.target.value })} placeholder="Ví dụ: Lương tháng, tiền điện, thu tiền khách buôn…" /></Field>
      <Field label="Số tiền"><input className="input num" inputMode="numeric" value={v.amount} onChange={(e) => set({ amount: e.target.value })} onBlur={() => set({ amount: money(parseMoney(v.amount)) })} /></Field>
      {save.error && <Alert tone="bad" className="full">{errorText(save.error)}</Alert>}
    </Modal>
  );
}
