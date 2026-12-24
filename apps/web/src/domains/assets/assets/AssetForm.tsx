/** Form thẻ tài sản, công cụ: thông tin, thông số, ảnh. */
import { shrinkImage } from '../../../features/system/TenantPage';
import { PlanDialog, PostingDialog } from './AssetPosting';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { api, errorText } from '@/lib/api';
import { date, money } from '@/lib/format';
import { useAuth } from '@/lib/auth';
import { useBranches, BranchPicker } from '@/components/filters';
import { ErrorBox, Field, Modal, useViewAgain, Button } from '@/components/ui';
import { AccountPicker, ListPicker } from '@/components/pickers';
import { PrintButton } from '@/components/print';
import { assetTemplates, loadAssetCards } from './assetPrint';
import { type Asset, type AssetKind, useCategories, useDim, type AssetEvent, type Allocation, parseMoney, KIND_LABEL, STATUS_LABEL } from './assets-common';
import { eventText, EventDialog } from './AssetDialogs';

export function AssetForm({ value, kind, printScreen, onClose }: { value: Partial<Asset> & { isNew?: boolean }; kind: AssetKind; printScreen: string; onClose: () => void }) {
  const qc = useQueryClient();
  const { can } = useAuth();
  const readOnly = !can('catalog:write');
  const [v, setV] = useState(value);
  const [eventKind, setEventKind] = useState<'revaluation' | 'transfer' | 'audit' | null>(null);
  const [posting, setPosting] = useState<'increase' | 'decrease' | null>(null);
  const [showPlan, setShowPlan] = useState(false);
  const set = (p: Partial<Asset>) => setV((x) => ({ ...x, ...p }));
  const { data: branches = [] } = useBranches();
  const { data: categories = [] } = useCategories();
  const { data: costItems = [] } = useDim('cost_item');
  const { data: departments = [] } = useDim('department');
  const { data: toolGroups = [] } = useDim('tool_group');
  const { data: usagePurposes = [] } = useDim('usage_purpose');
  const events = useQuery({ queryKey: ['asset-events', value.code], enabled: !value.isNew, queryFn: () => api.get<AssetEvent[]>('/api/v1/asset-events', { assetCode: value.code }) });
  const cats = categories.filter((c) => c.kind === kind && (c.isActive || c.code === v.categoryCode));
  const branchItems = branches.map((b) => ({ code: b.code, name: b.name }));
  const pickCategory = (code: string) => {
    const c = categories.find((x) => x.code === code);
    set({ categoryCode: code || null, ...(c && value.isNew ? { assetAccount: c.assetAccount, depreciationAccount: c.depreciationAccount, expenseAccount: c.expenseAccount, usefulLifeMonths: v.usefulLifeMonths || c.usefulLifeMonths || undefined } : {}) });
  };
  const base = v.depreciableAmount || v.originalCost;
  const monthly = v.monthlyAmount || (base && v.usefulLifeMonths ? Math.round(base / v.usefulLifeMonths) : 0);
  const allocations = v.allocations ?? [];
  const allocTotal = allocations.reduce((s, a) => s + Number(a.percent || 0), 0);
  const setAlloc = (i: number, p: Partial<Allocation>) => set({ allocations: allocations.map((a, j) => (j === i ? { ...a, ...p } : a)) });
  const viewAgain = useViewAgain();
  const save = useMutation({
    mutationFn: () => {
      const body = {
        code: v.code, name: v.name, kind, categoryCode: v.categoryCode || null, branchCode: v.branchCode || branches.find((b) => b.isActive)?.code, unit: v.unit ?? '', quantity: v.quantity ?? 1,
        acquiredDate: v.acquiredDate || null, startDate: v.startDate, originalCost: v.originalCost, depreciableAmount: v.depreciableAmount || null, usefulLifeMonths: v.usefulLifeMonths,
        monthlyAmount: v.monthlyAmount || null, openingAccumulated: v.openingAccumulated ?? 0, openingAsOf: v.openingAsOf || null,
        openingRemainingMonths: v.openingRemainingMonths ?? null, assetAccount: v.assetAccount || null, depreciationAccount: v.depreciationAccount, expenseAccount: v.expenseAccount,
        costItemCode: v.costItemCode || null, departmentCode: v.departmentCode || null, contractCode: v.contractCode || null,
        toolGroupCode: v.toolGroupCode || null, usagePurposeCode: v.usagePurposeCode || null,
        specs: (v.specs ?? []).filter((s) => s.name.trim() && s.value.trim()),
        allocations: allocations.filter((a) => a.expenseAccount && a.percent).map((a) => ({ ...a, percent: Number(a.percent) })),
        status: v.status, disposedDate: v.disposedDate || null, note: v.note ?? '',
      };
      return value.isNew ? api.post('/api/v1/assets', body) : api.put(`/api/v1/assets/${value.code}`, body);
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['assets'] }); if (value.isNew) onClose(); else viewAgain[1](); },
  });
  const remove = useMutation({
    mutationFn: () => api.delete(`/api/v1/assets/${value.code}`),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['assets'] }); onClose(); },
  });
  const num = (s: string) => parseMoney(s);
  return (
    <Modal viewAgain={viewAgain} viewFirst={!value.isNew && !readOnly} wide title={value.isNew ? `Thêm ${KIND_LABEL[kind].toLowerCase()}` : `${KIND_LABEL[kind]} ${value.code}`} onClose={onClose}
      footer={<>
        {!value.isNew && !readOnly && <Button data-view-ok variant="danger" style={{ marginRight: 'auto' }} disabled={remove.isPending} onClick={() => window.confirm('Xoá thẻ này? Chỉ xoá được thẻ chưa trích tháng nào.') && remove.mutate()}>Xoá thẻ</Button>}
        {!value.isNew && value.code && <span data-view-ok><PrintButton screen={printScreen} templates={assetTemplates(kind, value.status === 'disposed' ? 'first' : false)} title="In thẻ theo nội dung đã ghi" getDocs={() => loadAssetCards([value as Asset])} /></span>}
        <Button onClick={onClose}>Đóng</Button>
        {!readOnly && <Button variant="primary" disabled={save.isPending || !v.code || !v.name || !v.startDate || !v.originalCost || !v.usefulLifeMonths || !v.depreciationAccount || !v.expenseAccount || (allocations.length > 0 && Math.abs(allocTotal - 100) > 0.001)} onClick={() => save.mutate()}>Ghi</Button>}
      </>}>
      <Field label="Mã thẻ (*)"><input className="input mono" value={v.code ?? ''} disabled={!value.isNew} onChange={(e) => set({ code: e.target.value.trim() })} autoFocus={value.isNew} /></Field>
      <Field label="Tên (*)" full><input className="input" value={v.name ?? ''} onChange={(e) => set({ name: e.target.value })} /></Field>
      <Field label="Loại tài sản" hint="Chọn loại để điền sẵn tài khoản và số tháng">
        <ListPicker items={cats.map((c) => ({ code: c.code, name: c.name }))} value={v.categoryCode ?? ''} onChange={pickCategory} placeholder="Bấm để chọn" />
      </Field>
      <Field label="Chi nhánh đang dùng" hint={value.isNew ? undefined : 'Đổi chi nhánh bằng Điều chuyển ở phần Lịch sử'}>
        <BranchPicker activeOnly value={v.branchCode ?? branches.find((b) => b.isActive)?.code ?? ''} disabled={!value.isNew} onChange={(branchCode) => set({ branchCode })} />
      </Field>
      <Field label="Đơn vị tính / số lượng">
        <div className="row" style={{ gap: 6 }}>
          <input className="input" style={{ width: 90 }} value={v.unit ?? ''} onChange={(e) => set({ unit: e.target.value })} placeholder="Cái" />
          <input className="input num" style={{ width: 80 }} inputMode="numeric" value={v.quantity ?? 1} onChange={(e) => set({ quantity: num(e.target.value) ?? 1 })} />
        </div>
      </Field>
      <Field label="Ngày ghi tăng"><input type="date" className="input" value={v.acquiredDate ?? ''} onChange={(e) => set({ acquiredDate: e.target.value || null })} /></Field>
      <Field label="Ngày bắt đầu trích (*)" hint="Tháng đầu trích theo số ngày còn lại"><input type="date" className="input" value={v.startDate ?? ''} onChange={(e) => set({ startDate: e.target.value })} /></Field>
      <Field label="Nguyên giá (*)"><input className="input num" inputMode="numeric" value={v.originalCost ? money(v.originalCost) : ''} onChange={(e) => set({ originalCost: num(e.target.value) })} /></Field>
      <Field label="Giá trị tính khấu hao" hint="Trống = nguyên giá"><input className="input num" inputMode="numeric" value={v.depreciableAmount ? money(v.depreciableAmount) : ''} onChange={(e) => set({ depreciableAmount: num(e.target.value) ?? null })} /></Field>
      <Field label={kind === 'fixed_asset' ? 'Số tháng khấu hao (*)' : 'Số tháng phân bổ (*)'} hint={kind === 'fixed_asset' ? 'Theo khung Phụ lục I Thông tư 45/2013/TT-BTC' : undefined}>
        <input className="input num" inputMode="numeric" value={v.usefulLifeMonths ?? ''} onChange={(e) => set({ usefulLifeMonths: num(e.target.value) })} />
      </Field>
      <Field label="Mức trích mỗi tháng" hint={`Trống = giá trị tính khấu hao ÷ số tháng${monthly ? ` = ${money(monthly)}` : ''}`}>
        <input className="input num" inputMode="numeric" value={v.monthlyAmount ? money(v.monthlyAmount, { decimals: true }) : ''} onChange={(e) => set({ monthlyAmount: e.target.value.trim() ? Number(e.target.value.replace(/\./g, '').replace(',', '.')) || null : null })} placeholder={monthly ? money(monthly) : ''} />
      </Field>
      <Field label="Luỹ kế đã trích trước khi dùng phần mềm" hint="Tài sản chuyển từ sổ cũ"><input className="input num" inputMode="numeric" value={v.openingAccumulated ? money(v.openingAccumulated) : ''} onChange={(e) => set({ openingAccumulated: num(e.target.value) ?? 0 })} /></Field>
      <Field label="Luỹ kế tính tới ngày"><input type="date" className="input" value={v.openingAsOf ?? ''} onChange={(e) => set({ openingAsOf: e.target.value || null })} /></Field>
      <Field label="Số tháng còn lại (sau ngày trên)" hint="Hết số tháng này thì trích nốt phần còn lại"><input className="input num" inputMode="numeric" value={v.openingRemainingMonths ?? ''} onChange={(e) => set({ openingRemainingMonths: e.target.value === '' ? null : num(e.target.value) ?? null })} /></Field>
      {kind === 'fixed_asset' && <Field label="TK nguyên giá (*)"><AccountPicker postingOnly value={v.assetAccount ?? ''} onChange={(assetAccount) => set({ assetAccount })} placeholder="211x, 213x" /></Field>}
      <Field label={kind === 'fixed_asset' ? 'TK hao mòn (*)' : 'TK chờ phân bổ (*)'}><AccountPicker postingOnly value={v.depreciationAccount ?? ''} onChange={(depreciationAccount) => set({ depreciationAccount })} placeholder={kind === 'fixed_asset' ? '2141, 2143' : '24218, 24228'} /></Field>
      <Field label="TK chi phí (*)"><AccountPicker postingOnly value={v.expenseAccount ?? ''} onChange={(expenseAccount) => set({ expenseAccount })} placeholder="6424, 6414, 64231…" /></Field>
      <Field label="Khoản mục"><ListPicker items={costItems.filter((d) => d.isActive || d.code === v.costItemCode)} value={v.costItemCode ?? ''} onChange={(costItemCode) => set({ costItemCode })} placeholder={costItems.length ? 'Bấm để chọn' : 'Chưa khai danh mục'} /></Field>
      <Field label="Bộ phận"><ListPicker items={departments.filter((d) => d.isActive || d.code === v.departmentCode)} value={v.departmentCode ?? ''} onChange={(departmentCode) => set({ departmentCode })} placeholder={departments.length ? 'Bấm để chọn' : 'Chưa khai danh mục'} /></Field>
      {kind !== 'fixed_asset' && <Field label="Nhóm công cụ dụng cụ"><ListPicker items={toolGroups.filter((d) => d.isActive || d.code === v.toolGroupCode)} value={v.toolGroupCode ?? ''} onChange={(toolGroupCode) => set({ toolGroupCode })} placeholder={toolGroups.length ? 'Bấm để chọn' : 'Chưa khai danh mục'} /></Field>}
      <Field label="Mục đích sử dụng"><ListPicker items={usagePurposes.filter((d) => d.isActive || d.code === v.usagePurposeCode)} value={v.usagePurposeCode ?? ''} onChange={(usagePurposeCode) => set({ usagePurposeCode })} placeholder={usagePurposes.length ? 'Bấm để chọn' : 'Chưa khai danh mục'} /></Field>
      <Field label="Trạng thái">
        <select className="select input" value={v.status ?? 'in_use'} onChange={(e) => set({ status: e.target.value })}>
          {Object.entries(STATUS_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </Field>
      {v.status === 'disposed' && <Field label="Ngày ghi giảm (*)" hint="Trích tới hết ngày trước ngày này"><input type="date" className="input" value={v.disposedDate ?? ''} onChange={(e) => set({ disposedDate: e.target.value || null })} /></Field>}
      <Field label="Ghi chú" full><input className="input" value={v.note ?? ''} onChange={(e) => set({ note: e.target.value })} /></Field>

      <div className="full">
        <label className="field-title">Phân bổ chi phí cho nhiều nơi <span className="muted">(trống = toàn bộ vào TK chi phí, khoản mục, bộ phận ở trên, chi nhánh đang dùng)</span></label>
        {allocations.length > 0 && (
          <table className="grid voucher-lines" style={{ marginTop: 4 }}>
            <thead><tr><th style={{ width: 90 }} className="num">Tỷ lệ %</th><th style={{ width: 200 }}>Chi nhánh chịu chi phí</th><th style={{ width: 180 }}>TK chi phí</th><th>Khoản mục</th><th>Bộ phận</th><th style={{ width: 36 }} /></tr></thead>
            <tbody>
              {allocations.map((a, i) => (
                <tr key={i}>
                  <td><input className="input num" value={a.percent ?? ''} onChange={(e) => setAlloc(i, { percent: Number(e.target.value.replace(',', '.')) || 0 })} /></td>
                  <td><ListPicker items={branchItems} value={a.branchCode ?? ''} onChange={(branchCode) => setAlloc(i, { branchCode: branchCode || null })} placeholder="Chi nhánh đang dùng" /></td>
                  <td><AccountPicker postingOnly value={a.expenseAccount} onChange={(expenseAccount) => setAlloc(i, { expenseAccount })} /></td>
                  <td><ListPicker items={costItems} value={a.costItemCode ?? ''} onChange={(costItemCode) => setAlloc(i, { costItemCode: costItemCode || null })} /></td>
                  <td><ListPicker items={departments} value={a.departmentCode ?? ''} onChange={(departmentCode) => setAlloc(i, { departmentCode: departmentCode || null })} /></td>
                  <td><Button variant="ghost" size="sm" title="Xoá dòng" onClick={() => set({ allocations: allocations.filter((_, j) => j !== i) })}><Trash2 size={15} /></Button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div className="row" style={{ marginTop: 6, gap: 10 }}>
          {!readOnly && <Button size="sm" onClick={() => set({ allocations: [...allocations, { percent: allocations.length ? Math.max(0, 100 - allocTotal) : 100, branchCode: null, expenseAccount: v.expenseAccount ?? '', costItemCode: null, departmentCode: null, contractCode: null }] })}><Plus size={14} /> Thêm dòng phân bổ</Button>}
          {allocations.length > 0 && <span className={Math.abs(allocTotal - 100) > 0.001 ? 'text-bad' : 'muted'}>Tổng tỷ lệ: {allocTotal}%{Math.abs(allocTotal - 100) > 0.001 ? ' — phải bằng 100%' : ''}</span>}
        </div>
      </div>

      <SpecsEditor specs={v.specs ?? []} readOnly={readOnly} onChange={(specs) => set({ specs })} />
      {!value.isNew && value.code && <PhotoBox code={value.code} readOnly={readOnly} />}
      {!value.isNew && (
        <div className="full">
          <div className="muted" style={{ marginBottom: 6 }}>
            Đã trích: <b>{money(value.accumulated ?? 0)}</b> · còn lại <b>{money(value.remaining ?? 0)}</b>{value.lastPeriod ? ` · trích tới tháng ${value.lastPeriod.slice(5)}/${value.lastPeriod.slice(0, 4)}` : ''}
          </div>
          <label className="field-title">Lịch sử</label>
          {events.data?.length ? (
            <table className="grid" style={{ marginTop: 4 }}>
              <thead><tr><th style={{ width: 100 }}>Ngày</th><th style={{ width: 120 }}>Nghiệp vụ</th><th style={{ width: 100 }}>Số phiếu</th><th>Nội dung</th></tr></thead>
              <tbody>{events.data.map((e) => <tr key={e.id}><td>{date(e.date)}</td><td>{e.kindLabel}</td><td className="mono">{e.docNo}</td><td>{eventText(e)}</td></tr>)}</tbody>
            </table>
          ) : <div className="muted">Chưa có đánh giá lại, điều chuyển, kiểm kê.</div>}
          {!readOnly && (
            <div className="row" style={{ marginTop: 6, gap: 6 }}>
              <Button size="sm" onClick={() => setEventKind('revaluation')}>Đánh giá lại</Button>
              <Button size="sm" onClick={() => setEventKind('transfer')}>Điều chuyển</Button>
              <Button size="sm" onClick={() => setEventKind('audit')}>Kiểm kê</Button>
              <Button size="sm" onClick={() => setPosting('increase')} title="Lập phiếu kế toán ghi tăng: Nợ TK nguyên giá / chờ phân bổ, Có TK đối ứng">Hạch toán ghi tăng</Button>
              <Button size="sm" onClick={() => setPosting('decrease')} title="Lập phiếu kế toán ghi giảm, thanh lý, nhượng bán; chuyển thẻ sang đã ghi giảm">Ghi giảm / thanh lý</Button>
            </div>
          )}
          <div className="row" style={{ marginTop: 6 }}><Button size="sm" onClick={() => setShowPlan(true)}>Lịch khấu hao / phân bổ</Button></div>
        </div>
      )}
      <ErrorBox error={save.error ? errorText(save.error) : remove.error ? errorText(remove.error) : null} />
      {eventKind && value.code && <EventDialog kind={eventKind} assetCode={value.code} onClose={() => setEventKind(null)} />}
      {posting && value.code && <PostingDialog code={value.code} kind={posting} onClose={() => setPosting(null)} />}
      {showPlan && value.code && <PlanDialog code={value.code} onClose={() => setShowPlan(false)} />}
    </Modal>
  );
}

/** Thông số kỹ thuật của thẻ: danh sách tên – giá trị, gợi ý sẵn vài tên hay dùng. */
const SPEC_NAMES = ['Kích thước', 'Điện năng tiêu thụ', 'Model', 'Số khung / số máy', 'Biển số', 'Năm sản xuất', 'Nước sản xuất', 'Bảo hành đến'];

function SpecsEditor({ specs, readOnly, onChange }: { specs: { name: string; value: string }[]; readOnly: boolean; onChange: (s: { name: string; value: string }[]) => void }) {
  const set = (i: number, p: Partial<{ name: string; value: string }>) => onChange(specs.map((s, j) => (j === i ? { ...s, ...p } : s)));
  return (
    <div className="full">
      <label className="field-title">Thông số kỹ thuật</label>
      <datalist id="spec-names">{SPEC_NAMES.map((n) => <option key={n} value={n} />)}</datalist>
      {specs.length > 0 && (
        <table className="grid" style={{ marginTop: 4 }}>
          <tbody>
            {specs.map((s, i) => (
              <tr key={i}>
                <td style={{ width: 220 }}><input className="input" list="spec-names" value={s.name} disabled={readOnly} onChange={(e) => set(i, { name: e.target.value })} placeholder="Tên thông số" /></td>
                <td><input className="input" value={s.value} disabled={readOnly} onChange={(e) => set(i, { value: e.target.value })} placeholder="Giá trị" /></td>
                <td style={{ width: 40 }}>{!readOnly && <Button size="sm" title="Bỏ" onClick={() => onChange(specs.filter((_, j) => j !== i))}>×</Button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {!readOnly && <Button size="sm" style={{ marginTop: 6 }} onClick={() => onChange([...specs, { name: specs.length ? '' : 'Kích thước', value: '' }])}><Plus size={14} /> Thêm thông số</Button>}
      {readOnly && !specs.length && <div className="muted">Chưa khai thông số.</div>}
    </div>
  );
}

/** Ảnh thẻ tài sản: chọn ảnh (thu nhỏ về 800 điểm ảnh) là ghi luôn. */
function PhotoBox({ code, readOnly }: { code: string; readOnly: boolean }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['asset-photo', code], queryFn: () => api.get<{ photo: string | null }>(`/api/v1/assets/${encodeURIComponent(code)}/photo`) });
  const save = useMutation({
    mutationFn: (photo: string | null) => api.put(`/api/v1/assets/${encodeURIComponent(code)}/photo`, { photo }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['asset-photo', code] }); void qc.invalidateQueries({ queryKey: ['assets'] }); },
  });
  const [err, setErr] = useState<string | null>(null);
  const photo = q.data?.photo;
  return (
    <div className="full">
      <label className="field-title">Ảnh tài sản</label>
      <div className="row" style={{ gap: 12, alignItems: 'flex-start', marginTop: 4 }}>
        <div style={{ width: 220, height: 150, border: '1px dashed var(--line)', borderRadius: 6, display: 'grid', placeItems: 'center', background: '#fff', overflow: 'hidden' }}>
          {photo ? <a href={photo} target="_blank" rel="noreferrer"><img src={photo} alt={code} style={{ maxWidth: 216, maxHeight: 146 }} /></a> : <span className="muted">Chưa có ảnh</span>}
        </div>
        {!readOnly && (
          <div style={{ display: 'grid', gap: 6 }}>
            <label className="btn btn-sm">
              Chọn ảnh…
              <input type="file" accept="image/png,image/jpeg,image/webp" style={{ display: 'none' }}
                onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; setErr(null); try { save.mutate(await shrinkImage(f, 800)); } catch (x) { setErr((x as Error).message); } }} />
            </label>
            {photo && <Button size="sm" disabled={save.isPending} onClick={() => window.confirm('Bỏ ảnh của thẻ này?') && save.mutate(null)}>Bỏ ảnh</Button>}
            <span className="muted" style={{ fontSize: 12 }}>Ảnh tự thu nhỏ trước khi lưu.</span>
          </div>
        )}
      </div>
      <ErrorBox error={err ?? (save.error ? errorText(save.error) : null)} />
    </div>
  );
}
