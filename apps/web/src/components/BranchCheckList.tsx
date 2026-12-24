/** Danh sách tích chọn chi nhánh trong bảng lọc, kèm các bộ chi nhánh đã đặt tên. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Plus, Sparkles, X } from 'lucide-react';
import { useBranches } from './filters';
import { useFilterPanel } from './filterPanel';
import { Button } from '@/components/ui';
import { WarehouseCheckList } from './WarehouseCheckList';
import { BRANCH_NONE } from './report-panel-common';

export { BRANCH_NONE } from './report-panel-common';

/** Bấm Tìm kiếm mà chưa tích chi nhánh nào: báo và không tìm. Trả về true nếu được tìm. */
export function branchesPicked(branchCodes: string): boolean {
  if (branchCodes !== BRANCH_NONE) return true;
  window.alert('Chưa chọn chi nhánh. Hãy tích ít nhất một chi nhánh.');
  return false;
}

/** Bộ chọn chi nhánh đặt tên (dùng chung mọi màn, nhớ theo máy). */
interface BranchPreset { name: string; codes: string[] }

const PRESETS_KEY = 'ketoan.cn.presets';

const readPresets = (): BranchPreset[] => {
  try {
    const v = JSON.parse(localStorage.getItem(PRESETS_KEY) ?? '[]') as BranchPreset[];
    return Array.isArray(v) ? v.filter((p) => p && typeof p.name === 'string' && Array.isArray(p.codes)) : [];
  } catch { return []; }
};

const savePresets = (list: BranchPreset[]) => { try { localStorage.setItem(PRESETS_KEY, JSON.stringify(list)); } catch { /* bỏ qua */ } };

/** Chi nhánh đã tích của từng màn (nhớ theo máy, mỗi màn một chỗ). */
const pickedKey = (pathname: string) => `ketoan.cn.chon:${pathname}`;

/**
 * Chi nhánh: value là các mã cách nhau dấu phẩy; rỗng = tất cả (mọi ô đều tích); BRANCH_NONE = không chi nhánh nào.
 * Ô tìm lọc theo mã hoặc tên.
 * Nhớ theo màn: lần sau mở lại màn, các ô tích như lần trước (onRestore nhận giá trị nhớ; mặc định gọi onChange).
 *   Màn mở kèm chi nhánh chỉ định sẵn (bấm từ màn khác sang) thì không lấy giá trị nhớ.
 * Chọn nhanh: lưu các ô đang tích thành một bộ có tên (ví dụ "Chi nhánh Phú Thọ"); ở bất kỳ màn nào bấm tên bộ là tích đúng các chi nhánh đó.
 *   Danh sách vẫn hiện đủ mọi chi nhánh, bộ chọn chỉ đặt dấu tích.
 */
export function BranchCheckList({ value, onChange, onRestore }: { value: string; onChange: (v: string) => void; onRestore?: (v: string) => void }) {
  const { data: raw = [] } = useBranches();
  // Chỉ chi nhánh đang dùng (chi nhánh đã ngừng / mã cũ sau khi đổi mã không hiện); chi nhánh ngừng mà đang được chọn thì
  // vẫn giữ để bỏ tích được. Không tích gì (= tất cả) thì báo cáo vẫn gồm số liệu cũ của chi nhánh đã ngừng.
  const data = useMemo(() => {
    const sel = new Set(value && value !== BRANCH_NONE ? value.split(',') : []);
    return raw.filter((b) => b.isActive !== false || sel.has(b.code));
  }, [raw, value]);
  const { pathname } = useLocation();
  const keyRef = useRef(pickedKey(pathname));
  const restored = useRef(false);
  const [text, setText] = useState('');
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [presets, setPresets] = useState(readPresets);
  const [newName, setNewName] = useState<string | null>(null);
  const all = data.map((b) => b.code);
  const picked = useMemo(() => new Set(value === BRANCH_NONE ? [] : value ? value.split(',') : all), [value, all.join(',')]);

  useLayoutEffect(() => {
    if (restored.current) return;
    restored.current = true;
    if (value) return;
    try {
      const v = localStorage.getItem(keyRef.current);
      if (v && v !== BRANCH_NONE && v !== value) (onRestore ?? onChange)(v);
    } catch { /* bỏ qua */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!restored.current || value === BRANCH_NONE) return;
    try { if (value) localStorage.setItem(keyRef.current, value); else localStorage.removeItem(keyRef.current); } catch { /* bỏ qua */ }
  }, [value]);

  const q = text.trim().toLowerCase();
  const shown = data.filter((b) => !q || b.code.toLowerCase().includes(q) || b.name.toLowerCase().includes(q));
  const emit = (s: Set<string>) => onChange(s.size === all.length ? '' : s.size === 0 ? BRANCH_NONE : all.filter((c) => s.has(c)).join(','));
  const toggle = (code: string) => { const s = new Set(picked); if (s.has(code)) s.delete(code); else s.add(code); emit(s); };
  const allOn = all.length > 0 && picked.size === all.length;

  const usePreset = (p: BranchPreset) => { emit(new Set(p.codes.filter((c) => all.includes(c)))); setPresetsOpen(false); };
  const storePresets = (list: BranchPreset[]) => { setPresets(list); savePresets(list); };
  const addPreset = () => {
    const name = (newName ?? '').trim();
    if (!name) return;
    if (picked.size === 0) { window.alert('Chưa tích chi nhánh nào để lưu.'); return; }
    const codes = all.filter((c) => picked.has(c));
    const exists = presets.some((p) => p.name.toLowerCase() === name.toLowerCase());
    if (exists && !window.confirm(`Đã có bộ chọn "${name}". Thay bằng các chi nhánh đang tích?`)) return;
    storePresets([...presets.filter((p) => p.name.toLowerCase() !== name.toLowerCase()), { name, codes }].sort((a, b) => a.name.localeCompare(b.name, 'vi')));
    setNewName(null);
  };
  const removePreset = (p: BranchPreset) => { if (window.confirm(`Xoá bộ chọn "${p.name}"?`)) storePresets(presets.filter((x) => x !== p)); };
  const isCurrent = (p: BranchPreset) => p.codes.length === picked.size && p.codes.every((c) => picked.has(c));

  return (
    <div className="report-branches">
      <div className="report-branches-head">
        <input className="input" placeholder="Tìm mã, tên chi nhánh" value={text} onChange={(e) => setText(e.target.value)} />
        <label className="checkbox" title="Tích / bỏ tích tất cả"><input type="checkbox" checked={allOn} onChange={() => onChange(allOn ? BRANCH_NONE : '')} /> Chọn</label>
      </div>
      <div className="report-branches-list">
        {shown.map((b) => (
          <label key={b.code} className="report-branch" title={`${b.code} — ${b.name}`}>
            <span className="mono report-branch-code">{b.code}</span>
            <span className="report-branch-name">{b.name}</span>
            <input type="checkbox" checked={picked.has(b.code)} onChange={() => toggle(b.code)} />
          </label>
        ))}
        {shown.length === 0 && <div className="muted" style={{ padding: 6 }}>Không thấy chi nhánh nào</div>}
      </div>
      {presetsOpen && (
        <div className="report-presets">
          {presets.length === 0 && newName === null && <div className="muted report-presets-empty">Chưa có bộ chọn nào. Tích các chi nhánh rồi bấm "Lưu bộ chọn".</div>}
          {presets.map((p) => (
            <div key={p.name} className={`report-preset${isCurrent(p) ? ' current' : ''}`}>
              <button type="button" className="report-preset-use" onClick={() => usePreset(p)} title={p.codes.join(', ')}>
                <span className="report-preset-name">{p.name}</span>
                <span className="muted">{p.codes.length} CN</span>
              </button>
              <button type="button" className="report-preset-del" title="Xoá bộ chọn" onClick={() => removePreset(p)}><X size={12} /></button>
            </div>
          ))}
          {newName === null ? (
            <button type="button" className="report-preset-add" onClick={() => setNewName('')}><Plus size={12} /> Lưu bộ chọn mới ({picked.size} chi nhánh đang tích)</button>
          ) : (
            <form className="report-preset-new" data-no-search onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); addPreset(); }}>
              <input className="input" autoFocus placeholder="Tên, ví dụ: Chi nhánh Phú Thọ" value={newName} onChange={(e) => setNewName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setNewName(null); }} />
              <Button type="submit" variant="primary">Lưu</Button>
              <Button type="button" onClick={() => setNewName(null)}>Huỷ</Button>
            </form>
          )}
        </div>
      )}
      <div className="report-branches-foot">
        <span className="muted">{allOn ? `Tất cả ${all.length} chi nhánh` : picked.size === 0 ? 'Chưa chọn chi nhánh nào' : `Đang chọn ${picked.size} / ${all.length}`}</span>
        <button
          type="button"
          className={`report-preset-btn${presetsOpen ? ' on' : ''}`}
          title="Chọn nhanh theo bộ chi nhánh đã lưu"
          onClick={() => { setPresets(readPresets()); setPresetsOpen((x) => !x); setNewName(null); }}
        >
          <Sparkles size={12} /> Chọn nhanh
        </button>
      </div>
    </div>
  );
}

/** Chi nhánh trong bảng lọc: tích chọn, giữ bản nháp, chỉ đổi điều kiện xem khi bấm Tìm kiếm. */
export function PanelBranchList({ value, onChange, warehouses }: { value: string; onChange: (v: string) => void; warehouses?: { value: string; onChange: (v: string) => void } }) {
  const panel = useFilterPanel();
  const [draft, setDraft] = useState(value);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const valueRef = useRef(value);
  valueRef.current = value;
  useEffect(() => { setDraft(value); }, [value]);
  useEffect(() => panel?.register(() => {
    if (!branchesPicked(draftRef.current)) return false;
    if (draftRef.current !== valueRef.current) onChange(draftRef.current);
  }), [panel, onChange]);
  // Mã kho (nếu màn có lọc kho): bản nháp riêng, áp dụng cùng lúc bấm Tìm kiếm.
  const [whDraft, setWhDraft] = useState(warehouses?.value ?? '');
  const whRef = useRef(whDraft);
  whRef.current = whDraft;
  const whValue = warehouses?.value ?? '';
  const whValueRef = useRef(whValue);
  whValueRef.current = whValue;
  const whChange = warehouses?.onChange;
  useEffect(() => { setWhDraft(whValue); }, [whValue]);
  useEffect(() => (whChange ? panel?.register(() => { if (whRef.current !== whValueRef.current) whChange(whRef.current); }) : undefined), [panel, whChange]);
  return (
    <>
      <span className="muted" style={{ fontSize: 12, marginTop: 2 }}>Chi nhánh</span>
      <BranchCheckList value={draft} onChange={setDraft} onRestore={(v) => { setDraft(v); onChange(v); }} />
      {warehouses && (
        <>
          <span className="muted" style={{ fontSize: 12, marginTop: 4 }}>Mã kho</span>
          <WarehouseCheckList branches={draft} value={whDraft} onChange={setWhDraft} />
        </>
      )}
    </>
  );
}
