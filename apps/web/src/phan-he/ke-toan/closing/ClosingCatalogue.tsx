/** Kết chuyển: danh mục quy tắc và lịch sử thay đổi. */
import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ClosingRule } from '@ketoan/contracts';
import { api, errorText } from '@/lib/api';
import { dateTime } from '@/lib/format';
import { DataGrid, type Column } from '@/components/DataGrid';
import { CatalogToolbar } from '@/components/CatalogToolbar';
import { useAuth } from '@/lib/auth';
import { Empty, ErrorBox, Field, Loading, Modal, Alert, Button } from '@/components/ui';
import { AccountPicker } from '@/components/pickers';

interface RuleVersion { version: number; rules: ClosingRule[]; note: string; createdBy: string; createdAt: string }
export interface RulesData { rules: ClosingRule[]; isDefault: boolean; version: number | null; errors: string[]; warnings: string[] }

/** Loại kết chuyển (như frmClosingEntryCatalogue của phần mềm cũ). */
export const LOAI_LABEL: Record<ClosingRule['mode'], string> = {
  debit: 'Kết chuyển từ tài khoản NỢ sang tài khoản CÓ',
  credit: 'Kết chuyển từ tài khoản CÓ sang tài khoản NỢ',
  balance: 'Chương trình tự xác định',
};

const LOAI_HINT: Record<ClosingRule['mode'], string> = {
  debit: 'chuyển số phát sinh Nợ của tài khoản đi (chi phí, giảm trừ doanh thu): Nợ TK đến / Có TK đi',
  credit: 'chuyển số phát sinh Có của tài khoản đi (doanh thu, thu nhập): Nợ TK đi / Có TK đến',
  balance: 'dư bên nào chuyển bên đó (911, thu nhập / chi phí khác)',
};

const MODE_LABEL = LOAI_LABEL;

/** Danh mục bút toán kết chuyển (FrmClosingEntryCatalogueList của phần mềm cũ): Thêm · Sửa · Xóa · Nạp · Xuất. */
export function CatalogueList({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const { can } = useAuth();
  const editable = can('settings:write');
  const q = useQuery({ queryKey: ['closing-rules'], queryFn: () => api.get<RulesData>('/api/v1/closing/rules') });
  const [sel, setSel] = useState<{ r: ClosingRule; index: number } | null>(null);
  const [editing, setEditing] = useState<{ index: number | null } | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const exportRef = useRef<(() => void) | null>(null);
  const rules = q.data?.rules ?? [];
  const rows = rules.map((r, index) => ({ r, index })).sort((a, b) => a.r.seq - b.r.seq);
  const save = useMutation({
    mutationFn: (v: { rules: ClosingRule[]; note: string }) => api.put('/api/v1/closing/rules', { rules: [...v.rules].sort((a, b) => a.seq - b.seq), note: v.note }),
    onSuccess: () => { setSel(null); for (const k of ['closing-rules', 'closing-rule-versions', 'closing-runs']) void qc.invalidateQueries({ queryKey: [k] }); },
  });
  const code = (r: ClosingRule) => `${r.fromAccount} → ${r.toAccount}`;
  const remove = () => {
    if (!sel) return;
    if (window.confirm(`Bạn có chắc chắn muốn xóa bút toán kết chuyển ${code(sel.r)}${sel.r.description ? ` (${sel.r.description})` : ''} không?`)) save.mutate({ rules: rules.filter((_, j) => j !== sel.index), note: `Xoá ${code(sel.r)}` });
  };
  type Row = (typeof rows)[number];
  const cols: Column<Row>[] = [
    { key: 'seq', header: 'Thứ tự', type: 'number', width: 70, showZero: true, value: (x) => x.r.seq },
    { key: 'fromAccount', header: 'Từ tài khoản', type: 'code', width: 110, value: (x) => x.r.fromAccount },
    { key: 'toAccount', header: 'Tới tài khoản', type: 'code', width: 110, value: (x) => x.r.toAccount },
    { key: 'description', header: 'Diễn giải', width: 280, value: (x) => x.r.description },
    { key: 'includeOpening', header: 'Số dư cuối kỳ', type: 'check', width: 110, value: (x) => x.r.includeOpening },
    { key: 'mode', header: 'Kiểu', width: 270, value: (x) => LOAI_LABEL[x.r.mode] },
    { key: 'isActive', header: 'Áp dụng', type: 'check', width: 80, title: 'Áp dụng (thêm của ketoan)', value: (x) => x.r.isActive },
  ];
  return (
    <Modal wide title="Danh mục bút toán kết chuyển" onClose={onClose} footer={<Button onClick={onClose}>Đóng</Button>}>
      <div className="full">
        <CatalogToolbar
          canWrite={editable} hasSelection={Boolean(sel)} busy={save.isPending}
          onAdd={() => setEditing({ index: null })} onEdit={() => sel && setEditing({ index: sel.index })} onDelete={remove}
          onRefresh={() => q.refetch()} onExport={() => exportRef.current?.()}
          extra={<Button variant="ghost" size="sm" onClick={() => setShowHistory((x) => !x)}>{showHistory ? 'Ẩn lịch sử phiên bản' : 'Lịch sử phiên bản'}</Button>}
        />
        <div className="muted" style={{ margin: '6px 0' }}>
          Phần mềm chạy lần lượt theo cột <b>Thứ tự</b>: bước sau thấy kết quả của bước trước. "Từ tài khoản" là đầu số, gồm mọi tài khoản con; "Tới tài khoản" phải là tài khoản chi tiết.
          {q.data?.isDefault && ' Đang dùng bộ mặc định; thêm / sửa thì lưu thành bộ riêng của đơn vị.'}
          {q.data && !q.data.isDefault && q.data.version !== null && ` Đang dùng phiên bản ${q.data.version}.`}
          {' '}Sửa danh mục thì các kỳ đã kết chuyển theo bộ cũ được đánh dấu "Cần kết chuyển lại".
        </div>
        {q.data?.errors.length ? <Alert tone="bad" style={{ marginBottom: 6 }}>Bút toán kết chuyển mẫu có lỗi, chưa kết chuyển được:<ul style={{ margin: '4px 0 0 18px' }}>{q.data.errors.map((e) => <li key={e}>{e}</li>)}</ul></Alert> : null}
        {q.data?.warnings.length ? <Alert tone="warn" style={{ marginBottom: 6 }}><ul style={{ margin: '0 0 0 18px' }}>{q.data.warnings.map((w) => <li key={w}>{w}</li>)}</ul></Alert> : null}
        <ErrorBox error={q.error ? errorText(q.error) : save.error && !editing ? errorText(save.error) : null} />
        {q.isLoading ? <Loading /> : (
          <DataGrid
            storageKey="acc7-but-toan-ket-chuyen" exportName="Danh mục bút toán kết chuyển" exportRef={exportRef} groupable
            rows={rows} rowKey={(x) => String(x.index)} onSelect={setSel} onRowDoubleClick={(x) => editable && setEditing({ index: x.index })}
            rowClassName={(x) => (x.r.isActive ? '' : 'muted')} footerLabel={false} maxHeight="55vh" columns={cols}
          />
        )}
        {showHistory && <div style={{ paddingTop: 12 }}><RuleHistory /></div>}
      </div>
      {editing && (
        <CatalogueForm
          rules={rules} index={editing.index} saving={save.isPending} error={save.error ? errorText(save.error) : null}
          onClose={() => { setEditing(null); save.reset(); }}
          onSave={(next, note) => save.mutate({ rules: next, note }, { onSuccess: () => setEditing(null) })}
        />
      )}
    </Modal>
  );
}

/** Thông tin bút toán kết chuyển (frmClosingEntryCatalogue của phần mềm cũ): Thông tin chung, Kiểu kết chuyển, Loại kết chuyển; Ghi / Đóng. */
function CatalogueForm({ rules, index, saving, error, onClose, onSave }: {
  rules: ClosingRule[]; index: number | null; saving: boolean; error: string | null; onClose: () => void; onSave: (rules: ClosingRule[], note: string) => void;
}) {
  const isNew = index === null;
  const closingStep = rules.find((x) => x.fromAccount.startsWith('911'));
  const nextSeq = Math.max(0, Math.min(Math.max(0, ...rules.filter((x) => !x.fromAccount.startsWith('911')).map((x) => x.seq)) + 1, closingStep ? closingStep.seq - 1 : 9999));
  const [r, setR] = useState<ClosingRule>(() => (index !== null ? rules[index]! : { seq: nextSeq, fromAccount: '', toAccount: '911', mode: 'debit', description: '', isActive: true, includeOpening: false }));
  const [problem, setProblem] = useState<string | null>(null);
  const set = (patch: Partial<ClosingRule>) => { setR((x) => ({ ...x, ...patch })); setProblem(null); };
  const submit = () => {
    const clean = { ...r, fromAccount: r.fromAccount.trim(), toAccount: r.toAccount.trim(), description: r.description.trim() };
    if (!clean.description) return setProblem('Bạn chưa nhập Diễn giải');
    if (!clean.fromAccount || !clean.toAccount) return setProblem('Bạn chưa chọn Tài khoản đi / Tài khoản đến');
    if (clean.fromAccount === clean.toAccount) return setProblem('Tài khoản kết chuyển không được trùng nhau');
    onSave(isNew ? [...rules, clean] : rules.map((x, j) => (j === index ? clean : x)), `${isNew ? 'Thêm' : 'Sửa'} ${clean.fromAccount} → ${clean.toAccount}`);
  };
  return (
    <Modal title="Thông tin bút toán kết chuyển" onClose={onClose} footer={
      <>
        <Button variant="primary" disabled={saving} onClick={submit}>Ghi</Button>
        <Button onClick={onClose}>Đóng</Button>
      </>
    }>
      <fieldset className="full" style={{ border: '1px solid var(--line)', borderRadius: 8, padding: '8px 12px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px 14px' }}>
        <legend style={{ padding: '0 6px', fontWeight: 600 }}>Thông tin chung</legend>
        <Field label="Thứ tự tính toán" hint="Chạy từ nhỏ đến lớn; 911 → 421 luôn sau cùng"><input className="input num" type="number" min={0} max={9999} value={r.seq} onChange={(e) => set({ seq: Number(e.target.value) })} /></Field>
        <Field label="Diễn giải (*)"><input className="input" value={r.description} onChange={(e) => set({ description: e.target.value })} /></Field>
        <Field label="Tài khoản đi" hint="Đầu số, gồm mọi tài khoản con"><AccountPicker value={r.fromAccount} onChange={(fromAccount) => set({ fromAccount })} /></Field>
        <Field label="Tài khoản đến" hint="Tài khoản chi tiết"><AccountPicker postingOnly value={r.toAccount} onChange={(toAccount) => set({ toAccount })} /></Field>
      </fieldset>
      <fieldset className="full" style={{ border: '1px solid var(--line)', borderRadius: 8, padding: '8px 12px', display: 'flex', flexWrap: 'wrap', gap: '6px 24px' }}>
        <legend style={{ padding: '0 6px', fontWeight: 600 }}>Kiểu kết chuyển</legend>
        <label className="checkbox" title="Cộng cả số dư đầu kỳ của tài khoản đi (bước kết chuyển lãi lỗ 911 → 421)"><input type="radio" name="kieu" checked={r.includeOpening} onChange={() => set({ includeOpening: true })} /> Kết chuyển số dư cuối.</label>
        <label className="checkbox"><input type="radio" name="kieu" checked={!r.includeOpening} onChange={() => set({ includeOpening: false })} /> Kết chuyển số phát sinh</label>
      </fieldset>
      <fieldset className="full" style={{ border: '1px solid var(--line)', borderRadius: 8, padding: '8px 12px', display: 'flex', flexWrap: 'wrap', gap: '6px 24px' }}>
        <legend style={{ padding: '0 6px', fontWeight: 600 }}>Loại kết chuyển</legend>
        {(['credit', 'debit', 'balance'] as const).map((m) => (
          <label key={m} className="checkbox" title={LOAI_HINT[m]}><input type="radio" name="loai" checked={r.mode === m} onChange={() => set({ mode: m })} /> {LOAI_LABEL[m]}</label>
        ))}
      </fieldset>
      <div className="full row" style={{ gap: 16 }}>
        <span className="muted" style={{ fontSize: 12 }}>{LOAI_HINT[r.mode]}</span>
        <span className="spacer" />
        <label className="checkbox"><input type="checkbox" checked={r.isActive} onChange={(e) => set({ isActive: e.target.checked })} /> Áp dụng</label>
      </div>
      {problem || error ? <Alert tone="bad" className="full">{problem ?? error}</Alert> : null}
    </Modal>
  );
}

/** Lịch sử phiên bản bộ bút toán kết chuyển mẫu: ai sửa, lúc nào, lý do; bấm một phiên bản để xem đủ danh sách. */
function RuleHistory() {
  const q = useQuery({ queryKey: ['closing-rule-versions'], queryFn: () => api.get<RuleVersion[]>('/api/v1/closing/rules/versions') });
  const [open, setOpen] = useState<number | null>(null);
  if (q.isLoading) return <Loading />;
  if (!q.data?.length) return <Empty text="Chưa có phiên bản nào: đơn vị đang dùng bộ mặc định" />;
  return (
    <div className="table-wrap" style={{ padding: '0 12px 12px' }}>
      <table className="grid">
        <thead><tr><th>Phiên bản</th><th>Lúc</th><th>Người sửa</th><th>Lý do</th><th className="num">Số bước</th></tr></thead>
        <tbody>
          {q.data.flatMap((v) => [
            <tr key={v.version} className="clickable" onClick={() => setOpen(open === v.version ? null : v.version)}>
              <td>v.{v.version}</td><td className="muted">{dateTime(v.createdAt)}</td><td>{v.createdBy}</td><td>{v.note}</td><td className="num">{v.rules.length}</td>
            </tr>,
            open === v.version && (
              <tr key={`${v.version}-rules`}><td colSpan={5}>
                <table className="grid">
                  <thead><tr><th>Thứ tự</th><th>Từ TK</th><th>Sang TK</th><th>Cách kết chuyển</th><th>Diễn giải</th><th>Lấy số dư đầu</th><th>Áp dụng</th></tr></thead>
                  <tbody>{v.rules.map((r, i) => <tr key={i}><td>{r.seq}</td><td className="mono">{r.fromAccount}</td><td className="mono">{r.toAccount}</td><td>{MODE_LABEL[r.mode]}</td><td>{r.description}</td><td>{r.includeOpening ? 'Có' : ''}</td><td>{r.isActive ? 'Có' : 'Không'}</td></tr>)}</tbody>
                </table>
              </td></tr>
            ),
          ])}
        </tbody>
      </table>
    </div>
  );
}
