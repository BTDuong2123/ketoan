/** Kết chuyển: form chạy kết chuyển một kỳ (xem trước rồi ghi). */
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ClosingRule } from '@ketoan/contracts';
import { api, errorText } from '@/lib/api';
import { BranchCheckList, SideField, branchesPicked } from '@/components/ReportPanel';
import { DataGrid, type Column } from '@/components/DataGrid';
import { useAuth } from '@/lib/auth';
import { useBranches } from '@/components/filters';
import { ErrorBox, Loading, Modal, Alert, Button } from '@/components/ui';
import { lastMonth, type RunResult, type FiscalPeriod, monthText } from './closing-common';
import { type RulesData, LOAI_LABEL } from './ClosingCatalogue';

/**
 * Thêm phiếu kết chuyển (frmClosingEntry2 "Kết chuyển lãi/ lỗ"): Năm, Kỳ kế toán, Chi nhánh kết chuyển; bên phải lưới danh mục
 * bút toán kết chuyển (chạy theo thứ tự); nút Kết chuyển.
 */
export function ClosingAddForm({ initialPeriod, initialBranches, onClose, onDone }: { initialPeriod?: string; initialBranches?: string; onClose: () => void; onDone: (msg: string) => void }) {
  const qc = useQueryClient();
  const { can } = useAuth();
  const canEditRules = can('settings:write');
  const [period, setPeriod] = useState(initialPeriod ?? '');
  const [year, setYear] = useState(Number((initialPeriod ?? lastMonth()).slice(0, 4)));
  const [branchCodes, setBranchCodes] = useState(initialBranches ?? '');
  const [cascade, setCascade] = useState(false);
  const [results, setResults] = useState<RunResult[] | null>(null);
  const [seqs, setSeqs] = useState<Record<number, number>>({}); // thứ tự sửa trên lưới, theo vị trí trong danh mục
  const { data: branches = [] } = useBranches();
  const rules = useQuery({ queryKey: ['closing-rules'], queryFn: () => api.get<RulesData>('/api/v1/closing/rules') });
  // Năm và Kỳ kế toán lấy từ danh mục kỳ kế toán (như phần mềm cũ: PeriodList), năm mới nhất trước.
  const periods = useQuery({ queryKey: ['periods', 'all'], queryFn: () => api.get<FiscalPeriod[]>('/api/v1/periods') });
  const all = periods.data ?? [];
  const years = [...new Set([...all.map((p) => p.year), ...(initialPeriod ? [Number(initialPeriod.slice(0, 4))] : [])])].sort((x, y) => y - x);
  const ofYear = all.filter((p) => p.year === year).sort((x, y) => y.month - x.month).map((p) => `${p.year}-${String(p.month).padStart(2, '0')}`);
  if (initialPeriod && Number(initialPeriod.slice(0, 4)) === year && !ofYear.includes(initialPeriod)) ofYear.unshift(initialPeriod);
  // Kỳ mặc định: tháng trước nếu có trong danh mục, không thì kỳ mới nhất của năm.
  const chosen = period && ofYear.includes(period) ? period : ofYear.includes(lastMonth()) ? lastMonth() : ofYear[0] ?? '';
  useEffect(() => { if (!periods.isLoading && years.length && !years.includes(year)) setYear(years[0]!); }, [periods.isLoading, years.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps

  const saveOrder = useMutation({
    mutationFn: (next: ClosingRule[]) => api.put('/api/v1/closing/rules', { rules: next, note: 'Sửa thứ tự khi kết chuyển' }),
  });
  const run = useMutation({
    mutationFn: (codes: string[]) => api.post<RunResult[]>('/api/v1/closing/run', { period: chosen, branchCodes: codes, cascade }),
    onSuccess: (d) => {
      const bad = d.filter((r) => r.status === 'error' || r.status === 'blocked');
      // Có chi nhánh đã ghi sổ thì danh sách phía sau phải nạp lại, kể cả khi form còn mở để báo chi nhánh bị chặn.
      void qc.invalidateQueries({ queryKey: ['closing-runs'] });
      void qc.invalidateQueries({ queryKey: ['documents'] });
      if (!bad.length) onDone(`Cập nhật thành công! Đã kết chuyển kỳ ${monthText(chosen)}: ${d.filter((r) => !r.cascaded && r.status === 'posted').length} chi nhánh ghi sổ${d.some((r) => !r.cascaded && r.status === 'empty') ? `, ${d.filter((r) => !r.cascaded && r.status === 'empty').length} chi nhánh không có số để kết chuyển` : ''}.`);
      else setResults(d);
    },
  });
  const all_rules = rules.data?.rules ?? [];
  const rows = all_rules.map((r, index) => ({ ...r, index, seq: seqs[index] ?? r.seq })).filter((r) => r.isActive).sort((a, b) => a.seq - b.seq);
  const orderChanged = Object.entries(seqs).some(([i, v]) => all_rules[Number(i)]?.seq !== v);
  // Như phần mềm cũ: bấm Kết chuyển là chạy (có thanh chờ), xong báo "Cập nhật thành công!".
  const submit = async () => {
    if (!branchesPicked(branchCodes)) return;
    const codes = branchCodes ? branchCodes.split(',') : branches.filter((b) => b.isActive).map((b) => b.code);
    if (!codes.length) { window.alert('Bạn chưa chọn chi nhánh kết chuyển'); return; }
    if (!chosen) { window.alert('Bạn chưa chọn kỳ kế toán'); return; }
    if (!rows.length) { window.alert('Bạn chưa khai báo tài khoản kết chuyển'); return; }
    if (orderChanged) {
      // Thứ tự sửa trên lưới được lưu vào danh mục (một phiên bản mới) trước khi kết chuyển.
      try { await saveOrder.mutateAsync(all_rules.map((r, i) => ({ ...r, seq: seqs[i] ?? r.seq }))); } catch { return; }
      setSeqs({});
      void qc.invalidateQueries({ queryKey: ['closing-rules'] });
      void qc.invalidateQueries({ queryKey: ['closing-rule-versions'] });
    } else if (rules.data?.errors.length) { window.alert(`Bút toán kết chuyển mẫu chưa hợp lệ:\n${rules.data.errors.join('\n')}`); return; }
    run.mutate(codes);
  };
  type Row = (typeof rows)[number];
  const cols: Column<Row>[] = [
    {
      key: 'seq', header: 'Thứ tự', type: 'number', width: 80, showZero: true,
      render: (r) => (canEditRules
        ? <input className="input num" type="number" min={0} max={9999} value={r.seq} style={{ width: 64, padding: '1px 4px' }} title="Sửa thứ tự chạy (lưu vào danh mục khi bấm Kết chuyển)"
            onClick={(e) => e.stopPropagation()} onChange={(e) => setSeqs((x) => ({ ...x, [r.index]: Number(e.target.value) }))} />
        : r.seq),
    },
    { key: 'fromAccount', header: 'Từ tài khoản', type: 'code', width: 110 },
    { key: 'toAccount', header: 'Tới tài khoản', type: 'code', width: 110 },
    { key: 'description', header: 'Diễn giải', width: 280 },
    { key: 'includeOpening', header: 'Số dư cuối kỳ', type: 'check', width: 110 },
    { key: 'mode', header: 'Kiểu', width: 200, value: (r) => LOAI_LABEL[r.mode] },
  ];
  const busy = run.isPending || saveOrder.isPending;
  return (
    <Modal wide title="Kết chuyển lãi/ lỗ" onClose={onClose} footer={
      <>
        <Button variant="primary" disabled={busy || rules.isLoading || periods.isLoading} onClick={() => void submit()}>{busy ? 'Đang kết chuyển…' : 'Kết chuyển'}</Button>
        <Button onClick={onClose}>Đóng</Button>
      </>
    }>
      <div className="full" style={{ display: 'grid', gridTemplateColumns: 'minmax(220px, 280px) minmax(0, 1fr)', gap: 14 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <SideField label="Năm">
            <select className="select input" value={year} onChange={(e) => { setYear(Number(e.target.value)); setPeriod(''); setResults(null); }}>
              {years.map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
          </SideField>
          <SideField label="Kỳ kế toán">
            <select className="select input" value={chosen} onChange={(e) => { setPeriod(e.target.value); setResults(null); }}>
              {ofYear.map((p) => <option key={p} value={p}>Tháng {monthText(p)}</option>)}
            </select>
          </SideField>
          {!periods.isLoading && !ofYear.length && <span className="muted" style={{ fontSize: 12 }}>Năm {year} chưa có kỳ kế toán (DM Kỳ kế toán và khoá sổ, ACC2).</span>}
          <span className="muted" style={{ fontSize: 12 }}>Chi nhánh kết chuyển</span>
          <BranchCheckList value={branchCodes} onChange={setBranchCodes} onRestore={initialBranches ? undefined : setBranchCodes} />
          <label className="checkbox" title="Kết chuyển xong thì kết chuyển lại luôn các tháng sau (cùng năm) đã kết chuyển, ví dụ sau khi sửa bút toán kết chuyển mẫu">
            <input type="checkbox" checked={cascade} onChange={(e) => setCascade(e.target.checked)} /> Kết chuyển lại các tháng sau
          </label>
        </div>
        <div style={{ minWidth: 0 }}>
          <ErrorBox error={rules.error ? errorText(rules.error) : periods.error ? errorText(periods.error) : saveOrder.error ? errorText(saveOrder.error) : run.error ? errorText(run.error) : null} />
          {orderChanged && <Alert tone="warn" style={{ marginBottom: 6 }}>Đã sửa thứ tự trên lưới: bấm Kết chuyển sẽ lưu thứ tự mới vào danh mục bút toán kết chuyển (phiên bản mới) rồi mới kết chuyển.</Alert>}
          {results && (
            <div style={{ marginBottom: 8 }}>
              {results.filter((r) => r.status === 'error' || r.status === 'blocked').map((r) => (
                <Alert key={`${r.branchCode}-${r.period}`} tone="bad" style={{ marginBottom: 6 }}>
                                    {r.branchCode} {monthText(r.period)}: {r.status === 'blocked' ? `còn ${(r.blockers ?? []).map(monthText).join(', ')} chưa kết chuyển — kết chuyển lần lượt từng tháng.` : r.message}
                                  </Alert>
              ))}
              {results.some((r) => r.status === 'posted') && <Alert tone="ok">Các chi nhánh còn lại đã kết chuyển: {results.filter((r) => r.status === 'posted').map((r) => `${r.branchCode} ${monthText(r.period)}`).join(', ')}.</Alert>}
            </div>
          )}
          {rules.isLoading ? <Loading /> : (
            <DataGrid compact storageKey="acc6-them-but-toan" rows={rows} rowKey={(r) => String(r.index)} footerLabel={false} maxHeight="52vh" columns={cols} emptyText="Bạn chưa khai báo tài khoản kết chuyển" />
          )}
        </div>
      </div>
    </Modal>
  );
}
