import type { HTMLAttributes } from 'react';
import type { Tone } from './Badge';

/** Hộp thông báo trong trang. Lỗi (tone="bad") được trình đọc màn hình đọc ngay. */
export function Alert({ tone = 'info', className = '', ...rest }: HTMLAttributes<HTMLDivElement> & { tone?: Exclude<Tone, 'gray'> }) {
  return <div role={tone === 'bad' ? 'alert' : undefined} className={`alert alert-${tone} ${className}`.trimEnd()} {...rest} />;
}

export function ErrorBox({ error }: { error: string | null | undefined }) {
  if (!error) return null;
  return <Alert tone="bad" style={{ margin: 12 }}>{error}</Alert>;
}
