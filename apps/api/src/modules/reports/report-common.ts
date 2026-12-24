/** Phạm vi báo cáo, cộng dồn số tiền: dùng chung của các báo cáo. */
import { db } from '../../db/client.js';
import { Errors } from '../../core/errors.js';
import type { AuthContext } from '../../core/auth.js';
import type { Account } from '../../db/types.js';
import { reportRepository } from './report.repository.js';

export interface Cents {
  od: number;
  oc: number;
  d: number;
  c: number;
  cd: number;
  cc: number;
}

export const zero = (): Cents => ({ od: 0, oc: 0, d: 0, c: 0, cd: 0, cc: 0 });

export const add = (a: Cents, b: Cents) => {
  a.od += b.od; a.oc += b.oc; a.d += b.d; a.c += b.c; a.cd += b.cd; a.cc += b.cc;
};

export const split = (net: number): [number, number] => (net >= 0 ? [net, 0] : [0, -net]);

export async function resolveScope(auth: AuthContext, branchCodes?: string[]) {
  let branchIds: string[] | null = null;
  if (branchCodes?.length) {
    const rows = await reportRepository.branchIds(db, auth.tenantId, branchCodes);
    branchIds = rows.map((r) => r.id);
    if (!branchIds.length) throw Errors.validation('Chi nhánh không tồn tại');
  }
  return { branchIds };
}

/** Giá trị partner_id của dòng số dư không gắn đối tượng (xem ledger_balances_daily). */
/** partner_id của số dư không theo đối tượng (ledger_balances_daily). */
export const NO_PARTNER = '0';

export const tracksPartner = (a: Account | undefined) => Boolean(a && (a.track_partner || a.is_debt || a.normal_side === 'both'));
