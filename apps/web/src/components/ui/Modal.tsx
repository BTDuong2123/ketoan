import { Children, Fragment, isValidElement, useCallback, useEffect, useRef, useState, type ReactElement, type ReactNode, type SyntheticEvent } from 'react';
import { X } from 'lucide-react';
import { Badge } from './Badge';
import { Button } from './Button';

/**
 * Hộp thoại nhập liệu. `wide`: bản rộng cho phiếu có bảng nhiều cột.
 * `viewFirst` (bản ghi đã có): mở ở chế độ XEM — mọi ô nhập, nút thao tác trong thân bị khoá, chân hộp thoại chỉ có
 * [Sửa] [Thoát] (+ `viewActions`, ví dụ Xoá / In); bấm Sửa mới mở khoá và hiện chân hộp thoại của form (Ghi…).
 * Thẻ (tab), nút Hướng dẫn, liên kết và phần tử gắn data-view-ok vẫn bấm được khi đang xem.
 * Nút ở chân form gắn data-view-ok (Xoá, In, Huỷ phiếu…) tự hiện cả khi đang xem — không phải khai lại ở viewActions.
 * Mở bằng nút Sửa của thanh công cụ (openNextInEdit): vào thẳng chế độ sửa; bấm đúp dòng thì mở ở chế độ xem.
 * Phím tắt khi đang xem: Enter / F2 = Sửa (bấm đúp KHÔNG mở sửa — tránh sửa nhầm khi bấm đúp để chọn chữ).
 * `viewAgain` (từ useViewAgain): Ghi xong bản ghi đã có thì gọi viewAgain[1]() — ở lại hộp thoại, quay về chế độ xem.
 */
export function Modal({ title, onClose, children, footer, wide, viewFirst, viewActions, onEdit, viewAgain }: { title: ReactNode; onClose: () => void; children: ReactNode; footer: ReactNode; wide?: boolean; viewFirst?: boolean; viewActions?: ReactNode; onEdit?: () => void; viewAgain?: ViewAgain }) {
  const [locked, setLocked] = useState(() => Boolean(viewFirst) && !takeEditIntent());
  const viewSignal = viewAgain?.[0] ?? 0;
  useEffect(() => { if (viewSignal) setLocked(true); }, [viewSignal]);
  const mask = useRef<HTMLDivElement>(null);
  const edit = () => { setLocked(false); onEdit?.(); };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Hộp thoại lồng nhau: chỉ hộp trên cùng nhận phím.
      if (mask.current !== [...document.querySelectorAll('.modal-mask')].pop()) return;
      if (e.key === 'Escape') onClose();
      else if (locked && (e.key === 'F2' || (e.key === 'Enter' && !(e.target as HTMLElement).closest?.('button, a, textarea')))) { e.preventDefault(); edit(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, locked]); // eslint-disable-line react-hooks/exhaustive-deps
  const guard = (e: SyntheticEvent) => {
    if (!locked) return;
    const t = e.target as HTMLElement;
    if (t.closest('[data-view-ok], .tab, .tabs, .btn-help, a[href]')) return;
    if (!t.closest('input, select, textarea, button, label, [role="button"], [role="option"], [contenteditable="true"], .picker-drop')) return;
    if (e.type === 'keydown') {
      const k = e as unknown as KeyboardEvent;
      if (k.key === 'Tab' || k.key === 'Escape' || ((k.ctrlKey || k.metaKey) && (k.key === 'c' || k.key === 'a'))) return;
    }
    e.preventDefault(); e.stopPropagation();
  };
  return (
    <div className="modal-mask" ref={mask} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''} ${locked ? 'is-locked' : ''}`} role="dialog" aria-modal="true">
        <div className="modal-head">{title}{locked && <Badge tone="info" className="modal-viewing">Đang xem</Badge>}<button type="button" className="modal-x" data-view-ok onClick={onClose} aria-label="Đóng" title="Đóng (Esc)"><X size={18} /></button></div>
        <div className="modal-body" onClickCapture={guard} onMouseDownCapture={guard} onKeyDownCapture={guard} onPasteCapture={guard} onDropCapture={guard} onCutCapture={guard}>
          {children}
        </div>
        <div className="modal-foot">
          {locked ? <>
            {viewActions}{keepInView(footer)}
            <Button variant="primary" onClick={edit} autoFocus title="Phím tắt: Enter / F2">Sửa</Button>
            <Button onClick={onClose}>Thoát</Button>
          </> : footer}
        </div>
      </div>
    </div>
  );
}

/** Nút Sửa ở thanh công cụ gọi trước khi mở form: hộp thoại viewFirst mở kế tiếp vào thẳng chế độ sửa.
 * Hết hạn sau vài giây (form tải dữ liệu xong mới mở hộp thoại) để không ảnh hưởng lần mở sau. */
let editIntentAt = 0;
export function openNextInEdit() { editIntentAt = Date.now(); }
function takeEditIntent() {
  const hit = Date.now() - editIntentAt < 8000;
  editIntentAt = 0;
  return hit;
}

type ViewAgain = readonly [number, () => void];
/** Ghi xong bản ghi đã có: `const viewAgain = useViewAgain()`, truyền `<Modal viewAgain={viewAgain}>`, lưu xong gọi `viewAgain[1]()` thay cho onClose(). */
export function useViewAgain(): ViewAgain {
  const [n, setN] = useState(0);
  const back = useCallback(() => setN((x) => x + 1), []);
  return [n, back] as const;
}

/** Các nút ở chân form gắn data-view-ok (bóc các lớp <>…</>) — hiện cả khi hộp thoại đang xem. */
function keepInView(node: ReactNode): ReactNode[] {
  const out: ReactNode[] = [];
  // toArray gắn sẵn key cho từng nút (tránh cảnh báo key khi hiện lại ở chân hộp thoại).
  Children.toArray(node).forEach((c) => {
    if (!isValidElement(c)) return;
    const el = c as ReactElement<{ children?: ReactNode; 'data-view-ok'?: unknown }>;
    if (el.type === Fragment) out.push(...keepInView(el.props.children));
    else if (el.props['data-view-ok']) out.push(el);
  });
  return out;
}
