/** Dùng chung của báo cáo mua hàng. */
import { Errors } from '../../core/errors.js';

export const today = () => new Date().toISOString().slice(0, 10);

/** Kỳ: '2026-10' (tháng), '2026-Q4' (quý), '2026' (năm) → khoảng ngày. */
export function periodRange(period: string): [string, string] {
  if (/^\d{4}-\d{2}$/.test(period)) { const [y, m] = period.split('-').map(Number) as [number, number]; return [`${period}-01`, new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)]; }
  const q = /^(\d{4})-Q([1-4])$/.exec(period);
  if (q) { const y = Number(q[1]), s = (Number(q[2]) - 1) * 3 + 1; return [`${y}-${String(s).padStart(2, '0')}-01`, new Date(Date.UTC(y, s + 2, 0)).toISOString().slice(0, 10)]; }
  if (/^\d{4}$/.test(period)) return [`${period}-01-01`, `${period}-12-31`];
  throw Errors.validation('Kỳ theo dạng YYYY-MM, YYYY-Qn hoặc YYYY');
}
