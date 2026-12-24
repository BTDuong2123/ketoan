/** Dùng chung của các API đối tượng. */
import { type Db } from '../../db/client.js';
import { Errors } from '../../core/errors.js';

export const tags = ['Danh mục: Đối tượng'];
export const KINDS = ['customer', 'supplier', 'employee', 'internal', 'other'] as const;

/** Kiểm nhóm có trong danh mục. */
export async function assertGroups(trx: Db, tenantId: string, codes: (string | null | undefined)[]) {
  const unique = [...new Set(codes.filter((c): c is string => Boolean(c)))];
  if (!unique.length) return;
  const rows = await trx.selectFrom('partner_groups').select('code').where('tenant_id', '=', tenantId).where('code', 'in', unique).execute();
  const missing = unique.filter((c) => !rows.some((r) => r.code === c));
  if (missing.length) throw Errors.validation(`Nhóm đối tượng chưa có trong danh mục: ${missing.join(', ')}`);
}
