import type { CSSProperties, ReactNode } from 'react';

/** Ô nhập có nhãn ở trên. full: chiếm cả hàng của form; hint: dòng giải thích dưới ô. */
export function Field({ label, children, full, hint, className, style, title }: { label: ReactNode; children: ReactNode; full?: boolean; hint?: ReactNode; className?: string; style?: CSSProperties; title?: string }) {
  return (
    <div className={['field', full && 'full', className].filter(Boolean).join(' ')} style={style} title={title}>
      <label>{label}</label>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </div>
  );
}
