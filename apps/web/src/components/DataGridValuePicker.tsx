/** Bảng chọn nhanh giá trị của một cột (nút phễu ở tiêu đề). */
import { useEffect, useRef, useState } from 'react';
import { Button } from './ui';
import { fold } from './data-grid-logic';

/** Hộp lọc nhanh: tích chọn các giá trị của cột (có ô tìm, chọn tất cả). */
export function ValuePicker({ x, y, values, selected, onApply, onClose }: { x: number; y: number; values: [string, number][]; selected?: Set<string>; onApply: (sel: Set<string> | null) => void; onClose: () => void }) {
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<Set<string>>(() => new Set(selected ?? values.map(([v]) => v)));
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(); };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [onClose]);
  const shown = values.filter(([v]) => !q || fold(v).includes(fold(q))).slice(0, 2000);
  const allShown = shown.every(([v]) => sel.has(v));
  const toggleAll = () => setSel((s) => { const n = new Set(s); for (const [v] of shown) { if (allShown) n.delete(v); else n.add(v); } return n; });
  return (
    <div className="data-grid-picker" ref={ref} style={{ left: x, top: Math.min(y, window.innerHeight - 380) }}>
      <input autoFocus className="input" placeholder="Tìm giá trị…" value={q} onChange={(e) => setQ(e.target.value)} />
      <label className="checkbox all"><input type="checkbox" checked={allShown} onChange={toggleAll} /> (Chọn tất cả{q ? ' kết quả tìm' : ''})</label>
      <div className="data-grid-picker-list">
        {shown.map(([v, n]) => (
          <label key={v} className="checkbox"><input type="checkbox" checked={sel.has(v)} onChange={() => setSel((s) => { const x2 = new Set(s); if (x2.has(v)) x2.delete(v); else x2.add(v); return x2; })} /> <span className="v">{v || '(Trống)'}</span><span className="muted n">{n}</span></label>
        ))}
        {values.length > shown.length && !q && <div className="muted" style={{ padding: 4 }}>… gõ để tìm thêm</div>}
      </div>
      <div className="data-grid-picker-foot">
        <Button size="sm" onClick={() => onApply(null)}>Bỏ lọc cột</Button>
        <span className="spacer" />
        <Button size="sm" onClick={onClose}>Huỷ</Button>
        <Button variant="primary" size="sm" disabled={sel.size === 0} onClick={() => onApply(sel.size === values.length ? null : sel)}>Đồng ý</Button>
      </div>
    </div>
  );
}
