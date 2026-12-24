import type { HTMLAttributes, ReactNode } from 'react';

/** Khối nền trắng có viền. `pad`: có khoảng đệm bên trong (thẻ chữ, form); thẻ chứa bảng thì bỏ pad. */
export function Card({ pad, className, ...rest }: HTMLAttributes<HTMLDivElement> & { pad?: boolean }) {
  return <div className={['card', pad && 'card-body', className].filter(Boolean).join(' ')} {...rest} />;
}

/** Hàng thẻ số liệu tổng. */
export function Kpis({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={`kpis ${className ?? ''}`.trimEnd()} {...rest} />;
}

/** Một thẻ số liệu: nhãn, con số, dòng ghi chú. */
export function Kpi({ label, value, hint, valueClass, ...rest }: Omit<HTMLAttributes<HTMLDivElement>, 'children'> & { label: ReactNode; value: ReactNode; hint?: ReactNode; valueClass?: string }) {
  return (
    <Card {...rest} className={`kpi ${rest.className ?? ''}`.trimEnd()}>
      <div className="label">{label}</div>
      <div className={`value ${valueClass ?? ''}`.trimEnd()}>{value}</div>
      {hint && <div className="hint">{hint}</div>}
    </Card>
  );
}
