/** Dùng chung: kỳ, tài khoản theo dõi đối tượng. */
import type { Account } from '../../db/types.js';

export const tracksPartner = (a: Account | undefined) => Boolean(a && (a.track_partner || a.is_debt || a.normal_side === 'both'));

export const periodRange = (period: string) => {
  const [y, m] = period.split('-').map(Number) as [number, number];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${period}-01`, to: `${period}-${String(last).padStart(2, '0')}`, label: `${String(m).padStart(2, '0')}/${y}`, yearStart: `${y}-01-01` };
};
