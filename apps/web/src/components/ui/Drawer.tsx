import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { Button } from './Button';

/** Ngăn trượt bên phải (xem chi tiết, hướng dẫn). Esc để đóng. */
export function Drawer({ title, onClose, children, narrow, actions }: { title: ReactNode; onClose: () => void; children: ReactNode; narrow?: boolean; actions?: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <>
      <div className="drawer-mask" onClick={onClose} />
      <aside className={`drawer ${narrow ? 'narrow' : ''}`} role="dialog" aria-modal="true">
        <div className="drawer-head">
          <h2>{title}</h2>
          <div className="row">
            {actions}
            <Button variant="ghost" onClick={onClose} aria-label="Đóng"><X size={18} /></Button>
          </div>
        </div>
        <div className="drawer-body">{children}</div>
      </aside>
    </>
  );
}
