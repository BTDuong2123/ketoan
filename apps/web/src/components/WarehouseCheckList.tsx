/** Danh sách tích chọn kho trong bảng lọc. */
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { BRANCH_NONE } from './report-panel-common';

interface WarehouseOption { code: string; branchCode: string; name: string; isActive: boolean; isDefault: boolean }

/**
 * Mã kho của các chi nhánh đang tích (như màn tồn kho của phần mềm kế toán để bàn: tích chi nhánh thì hiện kho của chi nhánh đó).
 * value: các mã kho cách dấu phẩy; rỗng = không lọc theo kho (mọi kho). Kho mặc định gánh các dòng nhập xuất không ghi mã kho.
 * Bỏ tích chi nhánh thì các kho của chi nhánh đó tự rời khỏi danh sách đã chọn.
 */
export function WarehouseCheckList({ branches, value, onChange }: { branches: string; value: string; onChange: (v: string) => void }) {
  const { data = [] } = useQuery({ queryKey: ['warehouses'], queryFn: () => api.get<WarehouseOption[]>('/api/v1/warehouses'), staleTime: 60_000 });
  const [text, setText] = useState('');
  const [onlyActive, setOnlyActive] = useState(true);
  const pickedBranches = branches === BRANCH_NONE ? new Set<string>() : branches ? new Set(branches.split(',')) : null;
  const ofBranches = data.filter((w) => (!pickedBranches || pickedBranches.has(w.branchCode)) && (!onlyActive || w.isActive || value.split(',').includes(w.code)));
  const visibleCodes = new Set(ofBranches.map((w) => w.code));
  const picked = new Set(value ? value.split(',').filter((c) => visibleCodes.has(c)) : []);
  useEffect(() => {
    if (!value) return;
    const kept = value.split(',').filter((c) => visibleCodes.has(c));
    if (kept.length !== value.split(',').length) onChange(kept.join(','));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branches, data.length]);
  const q = text.trim().toLowerCase();
  const shown = ofBranches.filter((w) => !q || w.code.toLowerCase().includes(q) || w.name.toLowerCase().includes(q));
  const emit = (s: Set<string>) => onChange(ofBranches.filter((w) => s.has(w.code)).map((w) => w.code).join(','));
  const toggle = (code: string) => { const s = new Set(picked); if (s.has(code)) s.delete(code); else s.add(code); emit(s); };
  const allOn = ofBranches.length > 0 && picked.size === ofBranches.length;
  return (
    <div className="report-branches">
      <div className="report-branches-head">
        <input className="input" placeholder="Tìm mã, tên kho" value={text} onChange={(e) => setText(e.target.value)} />
        <label className="checkbox" title="Tích / bỏ tích tất cả kho đang hiện"><input type="checkbox" checked={allOn} onChange={() => emit(allOn ? new Set() : new Set(ofBranches.map((w) => w.code)))} /> Chọn</label>
      </div>
      <div className="report-branches-list">
        {shown.map((w) => (
          <label key={w.code} className="report-branch" title={`${w.code} — ${w.name} (chi nhánh ${w.branchCode})${w.isDefault ? ' · kho mặc định' : ''}`}>
            <span className="mono report-branch-code">{w.code}</span>
            <span className="report-branch-name">{w.name}{w.isDefault ? ' *' : ''}</span>
            <input type="checkbox" checked={picked.has(w.code)} onChange={() => toggle(w.code)} />
          </label>
        ))}
        {shown.length === 0 && <div className="muted" style={{ padding: 6 }}>{data.length ? 'Chi nhánh đang tích chưa có kho' : 'Chưa có danh mục kho (DM12)'}</div>}
      </div>
      <div className="report-branches-foot">
        <span className="muted">{picked.size === 0 ? 'Mọi kho' : `Đang chọn ${picked.size} / ${ofBranches.length} kho`}</span>
        <label className="checkbox" style={{ fontSize: 11 }} title="Chỉ hiện kho đang theo dõi"><input type="checkbox" checked={onlyActive} onChange={(e) => setOnlyActive(e.target.checked)} /> Đang dùng</label>
      </div>
    </div>
  );
}
