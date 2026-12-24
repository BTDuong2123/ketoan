/** Hộp thoại biến động tài sản và nhập từ Excel. */
import { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { api, errorText } from '@/lib/api';
import { money } from '@/lib/format';
import { useBranches, BranchPicker } from '@/components/filters';
import { ErrorBox, Field, Modal, Button, Alert } from '@/components/ui';
import { ListPicker } from '@/components/pickers';
import { downloadTemplate, readAssetFile, type ParsedRow } from './assetImport';
import { type AssetEvent, useAssets, today, parseMoney, AUDIT_RESULT, KIND_LABEL, type AssetKind } from './assets-common';

export function eventText(e: AssetEvent): string {
  if (e.kind === 'increase' || e.kind === 'decrease') return `Phiếu kế toán ${e.docNo}${e.note ? ` — ${e.note}` : ''}`;
  if (e.kind === 'transfer') return `Từ ${e.fromBranchCode} sang ${e.toBranchCode}${e.note ? ` — ${e.note}` : ''}`;
  if (e.kind === 'audit') return `${e.resultLabel ?? ''}${e.actualQuantity !== null && e.actualQuantity !== undefined ? ` · thực tế ${e.actualQuantity}/${e.bookQuantity ?? ''}` : ''}${e.note ? ` — ${e.note}` : ''}`;
  const parts = [];
  if (e.costDelta) parts.push(`nguyên giá ${e.costDelta > 0 ? '+' : ''}${money(e.costDelta)}`);
  if (e.accumulatedDelta) parts.push(`luỹ kế ${e.accumulatedDelta > 0 ? '+' : ''}${money(e.accumulatedDelta)}`);
  if (e.remainingMonths) parts.push(`còn ${e.remainingMonths} tháng`);
  if (e.monthlyAmount) parts.push(`mức tháng ${money(e.monthlyAmount)}`);
  return parts.join(', ') + (e.note ? ` — ${e.note}` : '');
}

/** Thêm một sự kiện cho tài sản: đánh giá lại, điều chuyển, kiểm kê. */
export function EventDialog({ kind, assetCode, onClose }: { kind: AssetEvent['kind']; assetCode?: string; onClose: () => void }) {
  const qc = useQueryClient();
  const { data: branches = [] } = useBranches();
  const assets = useAssets();
  const [f, setF] = useState({ assetCode: assetCode ?? '', date: today(), docNo: '', note: '', costDelta: '', accumulatedDelta: '', remainingMonths: '', monthlyAmount: '', toBranchCode: '', result: 'ok', actualQuantity: '' });
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const save = useMutation({
    mutationFn: () => api.post(`/api/v1/assets/${encodeURIComponent(f.assetCode)}/events`, {
      kind, date: f.date, docNo: f.docNo, note: f.note,
      ...(kind === 'revaluation' ? { costDelta: parseMoney(f.costDelta) ?? 0, accumulatedDelta: parseMoney(f.accumulatedDelta) ?? 0, remainingMonths: f.remainingMonths ? Number(f.remainingMonths) : null, monthlyAmount: parseMoney(f.monthlyAmount) ?? null } : {}),
      ...(kind === 'transfer' ? { toBranchCode: f.toBranchCode } : {}),
      ...(kind === 'audit' ? { result: f.result, actualQuantity: f.actualQuantity === '' ? null : Number(f.actualQuantity) } : {}),
    }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['asset-events'] }); void qc.invalidateQueries({ queryKey: ['assets'] }); onClose(); },
  });
  const title = kind === 'revaluation' ? 'Đánh giá lại tài sản' : kind === 'transfer' ? 'Điều chuyển tài sản' : 'Kiểm kê tài sản';
  return (
    <Modal title={title} onClose={onClose}
      footer={<><Button onClick={onClose}>Đóng</Button><Button variant="primary" disabled={save.isPending || !f.assetCode || !f.date} onClick={() => save.mutate()}>Ghi</Button></>}>
      <Field label="Tài sản" full>
        <ListPicker items={(assets.data ?? []).map((a) => ({ code: a.code, name: `${a.name} (${a.branchCode})` }))} value={f.assetCode} disabled={Boolean(assetCode)} onChange={(c) => set({ assetCode: c })} placeholder="Bấm để chọn tài sản" />
      </Field>
      <Field label="Ngày"><input type="date" className="input" value={f.date} onChange={(e) => set({ date: e.target.value })} /></Field>
      <Field label="Số phiếu / biên bản"><input className="input mono" value={f.docNo} onChange={(e) => set({ docNo: e.target.value })} /></Field>
      {kind === 'revaluation' && <>
        <Field label="Chênh lệch nguyên giá" hint="Tăng ghi số dương, giảm ghi số âm"><input className="input num" value={f.costDelta} onChange={(e) => set({ costDelta: e.target.value })} /></Field>
        <Field label="Chênh lệch luỹ kế khấu hao"><input className="input num" value={f.accumulatedDelta} onChange={(e) => set({ accumulatedDelta: e.target.value })} /></Field>
        <Field label="Số tháng còn phải trích" hint="Tính từ tháng đánh giá lại; trống = giữ thời gian cũ"><input className="input num" value={f.remainingMonths} onChange={(e) => set({ remainingMonths: e.target.value.replace(/\D/g, '') })} /></Field>
        <Field label="Mức trích tháng mới" hint="Trống = phần còn lại ÷ số tháng còn lại"><input className="input num" value={f.monthlyAmount} onChange={(e) => set({ monthlyAmount: e.target.value })} /></Field>
        <div className="full muted">Có hiệu lực từ tháng đánh giá lại. Bút toán chênh lệch (Nợ / Có 211, 214, 412…) lập bằng phiếu kế toán.</div>
      </>}
      {kind === 'transfer' && <>
        <Field label="Chi nhánh nhận">
          <BranchPicker activeOnly value={f.toBranchCode} onChange={(toBranchCode) => set({ toBranchCode })} />
        </Field>
        <div className="full muted">Tháng điều chuyển, số trích được chia cho hai chi nhánh theo số ngày dùng ở mỗi nơi. Dòng phân bổ đã chỉ định chi nhánh chịu chi phí thì không đổi.</div>
      </>}
      {kind === 'audit' && <>
        <Field label="Kết quả">
          <select className="select input" value={f.result} onChange={(e) => set({ result: e.target.value })}>{Object.entries(AUDIT_RESULT).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        </Field>
        <Field label="Số lượng thực tế"><input className="input num" value={f.actualQuantity} onChange={(e) => set({ actualQuantity: e.target.value.replace(/[^\d.]/g, '') })} /></Field>
      </>}
      <Field label="Ghi chú" full><input className="input" value={f.note} onChange={(e) => set({ note: e.target.value })} /></Field>
      <ErrorBox error={save.error ? errorText(save.error) : null} />
    </Modal>
  );
}

/* ------------------------------------------------------------------ Nhập từ Excel */
export function ImportDialog({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const [rows, setRows] = useState<ParsedRow[] | null>(null);
  const [unknown, setUnknown] = useState<string[]>([]);
  const [fileName, setFileName] = useState('');
  const [createBranches, setCreateBranches] = useState(false);
  const [readError, setReadError] = useState<string | null>(null);
  type ImportResult = { created: number; updated: number; dryRun?: boolean; errors: { row: number; code: string; problems: string[] }[]; warnings: { row: number; code: string; warnings: string[] }[] };
  const run = useMutation({
    mutationFn: (dryRun: boolean) => api.post<ImportResult>('/api/v1/assets/import', { assets: rows!.map((r) => r.data), createBranches, dryRun }),
    onSuccess: (r) => { if (!r.errors.length && !r.dryRun) void qc.invalidateQueries({ queryKey: ['assets'] }); },
  });
  const checked = Boolean(run.data?.dryRun && !run.data.errors.length);
  const done = Boolean(run.data && !run.data.dryRun && !run.data.errors.length);
  const warnings = run.data?.warnings ?? [];
  const localErrors = rows?.filter((r) => r.problems.length) ?? [];
  const serverErrors = run.data?.errors ?? [];
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setReadError(null); run.reset();
    try {
      const r = await readAssetFile(file);
      setRows(r.rows); setUnknown(r.unknownHeaders); setFileName(file.name);
    } catch (e) { setReadError(`Không đọc được tệp: ${(e as Error).message}`); }
  };
  const summary = useMemo(() => {
    if (!rows) return null;
    const by: Record<string, number> = {};
    for (const r of rows) by[String(r.data.kind)] = (by[String(r.data.kind)] ?? 0) + 1;
    return { total: rows.length, cost: rows.reduce((s, r) => s + Number(r.data.originalCost ?? 0), 0), acc: rows.reduce((s, r) => s + Number(r.data.openingAccumulated ?? 0), 0), by };
  }, [rows]);
  return (
    <Modal wide title="Nhập tài sản từ Excel" onClose={onClose}
      footer={<>
        <Button style={{ marginRight: 'auto' }} onClick={() => void downloadTemplate()}><Download size={16} /> Tải tệp mẫu</Button>
        <Button onClick={onClose}>Đóng</Button>
        <Button disabled={!rows?.length || localErrors.length > 0 || run.isPending || done} onClick={() => run.mutate(true)}>Kiểm tra</Button>
        <Button variant="primary" disabled={!checked || run.isPending || done} onClick={() => run.mutate(false)} title={checked ? '' : 'Bấm Kiểm tra trước'}>{run.isPending ? 'Đang xử lý…' : `Nhập ${rows?.length ?? 0} thẻ`}</Button>
      </>}>
      <div className="full">
        <p className="muted" style={{ marginTop: 0 }}>
          Chọn tệp .xlsx hoặc .csv theo tệp mẫu (một dòng một tài sản, gồm cả công cụ dụng cụ và chi phí trả trước). Tài sản chuyển sổ ghi luỹ kế đã khấu hao, tính tới ngày và số tháng còn lại:
          phần mềm trích từ tháng sau ngày đó. Bấm <b>Kiểm tra</b> trước (chưa ghi gì), không có lỗi thì bấm <b>Nhập</b>. Có dòng sai thì không ghi dòng nào. Mã đã có mà chưa trích tháng nào thì được cập nhật.
        </p>
        <input type="file" accept=".xlsx,.xls,.csv" onChange={(e) => void pick(e.target.files?.[0])} />
        <label className="checkbox" style={{ marginLeft: 16 }}><input type="checkbox" checked={createBranches} onChange={(e) => setCreateBranches(e.target.checked)} /> Chi nhánh chưa có thì tự tạo</label>
        {readError && <Alert tone="bad" style={{ marginTop: 8 }}>{readError}</Alert>}
        {unknown.length > 0 && <Alert tone="warn" style={{ marginTop: 8 }}>Cột không nhận ra (bỏ qua): {unknown.join(', ')}</Alert>}
        {summary && (
          <div style={{ marginTop: 10 }}>
            <b>{fileName}</b>: {summary.total} dòng ({Object.entries(summary.by).map(([k, n]) => `${KIND_LABEL[k as AssetKind] ?? k}: ${n}`).join(', ')}) · nguyên giá {money(summary.cost)} · luỹ kế đầu {money(summary.acc)}
          </div>
        )}
        {checked && <Alert tone="ok" style={{ marginTop: 8 }}>Kiểm tra xong: không có lỗi{warnings.length ? `, ${warnings.length} thẻ cần xem lại (bên dưới)` : ''}. Bấm "Nhập" để ghi.</Alert>}
        {done && <Alert tone="ok" style={{ marginTop: 8 }}>Đã nhập: tạo mới {run.data!.created}, cập nhật {run.data!.updated} thẻ.</Alert>}
        {warnings.length > 0 && (
          <div style={{ marginTop: 8, maxHeight: 220, overflow: 'auto' }}>
            <Alert tone="warn">{warnings.length} thẻ có số liệu cần xem lại (vẫn nhập được, phần mềm nhận đúng số trong tệp):</Alert>
            <table className="grid" style={{ marginTop: 6 }}>
              <thead><tr><th style={{ width: 70 }}>Dòng</th><th style={{ width: 130 }}>Mã</th><th>Cần xem lại</th></tr></thead>
              <tbody>{warnings.map((w) => <tr key={`w${w.row}`}><td>{(rows?.[w.row - 1]?.row) ?? w.row}</td><td className="mono">{w.code}</td><td>{w.warnings.join('; ')}</td></tr>)}</tbody>
            </table>
          </div>
        )}
        {(localErrors.length > 0 || serverErrors.length > 0) && (
          <div style={{ marginTop: 8, maxHeight: 260, overflow: 'auto' }}>
            <Alert tone="bad">Có {localErrors.length || serverErrors.length} dòng cần sửa trong tệp (chưa ghi dòng nào):</Alert>
            <table className="grid" style={{ marginTop: 6 }}>
              <thead><tr><th style={{ width: 70 }}>Dòng</th><th style={{ width: 130 }}>Mã</th><th>Lỗi</th></tr></thead>
              <tbody>
                {localErrors.map((r) => <tr key={`l${r.row}`}><td>{r.row}</td><td className="mono">{String(r.data.code ?? '')}</td><td>{r.problems.join('; ')}</td></tr>)}
                {serverErrors.map((r) => <tr key={`s${r.row}`}><td>{(rows?.[r.row - 1]?.row) ?? r.row}</td><td className="mono">{r.code}</td><td>{r.problems.join('; ')}</td></tr>)}
              </tbody>
            </table>
          </div>
        )}
        <ErrorBox error={run.error ? errorText(run.error) : null} />
      </div>
    </Modal>
  );
}
