/** Dùng chung của các API kế hoạch. */
import { z } from 'zod';
import { type Db } from '../../../db/client.js';
import { Errors } from '../../../core/errors.js';

export const tags = ['Kế hoạch tài chính'];
export const month = z.string().regex(/^\d{4}-\d{2}$/, 'Tháng dạng YYYY-MM');
export const lastDay = (p: string) => new Date(Date.UTC(Number(p.slice(0, 4)), Number(p.slice(5, 7)), 0)).toISOString().slice(0, 10);
export const todayVN = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
export const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

export async function branchIdOf(trx: Db, tenantId: string, code: string | null | undefined) {
  if (!code) return null;
  const b = await trx.selectFrom('branches').select('id').where('tenant_id', '=', tenantId).where('code', '=', code).executeTakeFirst();
  if (!b) throw Errors.validation(`Chi nhánh ${code} không có`);
  return b.id;
}
