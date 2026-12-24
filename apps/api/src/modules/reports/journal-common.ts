/** Dùng chung của các sổ nhật ký. */
import { sql } from 'kysely';

export interface Scope { tenantId: string; from: string; to: string; branchIds: string[] | null }
export const ACTIVE = sql`e.status = 'posted' AND NOT e.is_reversal`;
export const branchOf = (a: Scope, alias = 'l') => (a.branchIds ? sql`AND ${sql.ref(`${alias}.branch_id`)} = ANY(${a.branchIds}::bigint[])` : sql``);
