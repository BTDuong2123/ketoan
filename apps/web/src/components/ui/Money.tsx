import { money } from '@/lib/format';

/** Ô số tiền: căn phải, số âm màu đỏ, 0 để trống (mặc định). */
export function Money({ value, blankZero = true, bold }: { value: number | null | undefined; blankZero?: boolean; bold?: boolean }) {
  const v = value ?? 0;
  return <span className={`${v < 0 ? 'neg' : ''}`} style={bold ? { fontWeight: 700 } : undefined}>{money(v, { blankZero })}</span>;
}
