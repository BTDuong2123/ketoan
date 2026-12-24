import type { HTMLAttributes } from 'react';

export type Tone = 'ok' | 'warn' | 'bad' | 'info' | 'gray';

/** Nhãn nhỏ có màu theo ý nghĩa: ok xanh, warn vàng, bad đỏ, info xanh dương, gray xám. */
export function Badge({ tone = 'gray', className = '', ...rest }: HTMLAttributes<HTMLSpanElement> & { tone?: Tone }) {
  return <span className={`badge badge-${tone} ${className}`.trimEnd()} {...rest} />;
}

const STATUS: Record<string, { label: string; tone: Tone }> = {
  posted: { label: 'Đã ghi sổ', tone: 'ok' },
  pending: { label: 'Chờ định khoản', tone: 'warn' },
  error: { label: 'Lỗi', tone: 'bad' },
  cancelled: { label: 'Đã huỷ', tone: 'gray' },
  reversed: { label: 'Đã đảo', tone: 'gray' },
  unchanged: { label: 'Không đổi', tone: 'info' },
};

/** Trạng thái ghi sổ của chứng từ. */
export function StatusBadge({ status }: { status: string }) {
  const s = STATUS[status] ?? { label: status, tone: 'gray' as const };
  return <Badge tone={s.tone}>{s.label}</Badge>;
}
