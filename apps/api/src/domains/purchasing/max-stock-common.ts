/** Hàm nhỏ dùng chung của tồn tối đa. */
import { type Db } from '../../db/client.js';

export const today = () => new Date().toISOString().slice(0, 10);
export const addDays = (d: string, n: number) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
export const r3 = (x: number) => Math.round(x * 1000) / 1000;
export const json = <T>(v: unknown): T => (typeof v === 'string' ? JSON.parse(v) : v) as T;

export async function nextCode(trx: Db, tenantId: string, table: 'transfer_requests' | 'stock_max_requests', prefix: string) {
  const ym = today().slice(2, 7).replace('-', '');
  const like = `${prefix}${ym}-%`;
  const last = await trx.selectFrom(table).select('code').where('tenant_id', '=', tenantId).where('code', 'like', like).orderBy('code', 'desc').limit(1).executeTakeFirst();
  const n = last ? Number(last.code.split('-').pop()) || 0 : 0;
  return (k: number) => `${prefix}${ym}-${String(n + k).padStart(4, '0')}`;
}
