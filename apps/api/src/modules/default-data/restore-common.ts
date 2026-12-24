/** Dùng chung khi quay về dữ liệu gốc. */
import { sql } from 'kysely';
import type { Db } from '../../db/client.js';
import { readSeed } from './seed-files.js';

export interface RestoreResult { added: number; updated: number; removed: number; deactivated: number; warnings: string[] }

export interface Dataset {
  key: string;
  title: string;
  file: string;
  /** Mã màn danh mục liên quan (nút "Quay về dữ liệu gốc" ở màn đó). */
  screens: string[];
  current: (trx: Db, tenantId: string) => Promise<number>;
  restore: (trx: Db, tenantId: string) => Promise<RestoreResult>;
}

export const empty = (): RestoreResult => ({ added: 0, updated: 0, removed: 0, deactivated: 0, warnings: [] });

/** Bản ghi tự thêm (không có trong tệp): đã dùng thì khoá, chưa dùng thì xoá. */
export async function dropExtras(res: RestoreResult, extra: string[], isActive: (c: string) => boolean, used: () => Promise<Set<string>>, deactivate: (c: string) => Promise<unknown>, remove: (c: string) => Promise<unknown>) {
  if (!extra.length) return;
  const u = await used();
  for (const c of extra) {
    if (u.has(c)) { if (isActive(c)) { await deactivate(c); res.deactivated++; } }
    else { await remove(c); res.removed++; }
  }
}

/* ------------------------------------------------------------------ lý do */
/** JSON có khoá sắp xếp (so sánh cờ của lý do không phụ thuộc thứ tự khoá). */
export const stableJson = (v: unknown): string => JSON.stringify(v ?? {}, (_k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));

/* ------------------------------------------------------------------ bảng danh mục theo mã (loại tài sản, loại thuế, hình thức thanh toán, nhóm đối tượng) */
export type CodeTable = 'asset_categories' | 'tax_codes' | 'payment_methods' | 'partner_groups' | 'bank_accounts';

/** Thêm / cập nhật theo mã các cột của tệp; mã tự thêm: đã dùng thì khoá, chưa dùng thì xoá. */
export async function restoreByCode(trx: Db, tenantId: string, table: CodeTable, file: string, cols: string[], used: (codes: string[]) => Promise<Set<string>>, prepare?: (row: Record<string, unknown>, res: RestoreResult) => Promise<Record<string, unknown> | null>): Promise<RestoreResult> {
  const res = empty();
  const rows = [...readSeed<Record<string, unknown>>(file).rows].sort((x, y) => Number(x.is_active !== false) - Number(y.is_active !== false));
  const have = new Map((await (trx.selectFrom(table) as any).selectAll().where('tenant_id', '=', tenantId).execute() as Record<string, unknown>[]).map((x) => [String(x.code), x]));
  for (const raw of rows) {
    const r = prepare ? await prepare(raw, res) : raw;
    if (!r) continue;
    const values = Object.fromEntries(cols.filter((c) => c in r).map((c) => [c, r[c]]));
    const cur = have.get(String(r.code));
    if (!cur) { await (trx.insertInto(table) as any).values({ tenant_id: tenantId, code: r.code, ...values }).execute(); res.added++; }
    else if (Object.entries(values).some(([k, v]) => String(cur[k] ?? '') !== String(v ?? ''))) {
      await (trx.updateTable(table) as any).set(values).where('tenant_id', '=', tenantId).where('code', '=', r.code).execute();
      res.updated++;
    }
  }
  const keep = new Set(rows.map((r) => String(r.code)));
  const extra = [...have.keys()].filter((c) => !keep.has(c));
  await dropExtras(res, extra, (c) => Boolean(have.get(c)!.is_active), () => used(extra),
    (c) => (trx.updateTable(table) as any).set({ is_active: false }).where('tenant_id', '=', tenantId).where('code', '=', c).execute(),
    (c) => (trx.deleteFrom(table) as any).where('tenant_id', '=', tenantId).where('code', '=', c).execute());
  return res;
}

export const usedBy = (trx: Db, tenantId: string, q: (codes: string[]) => ReturnType<typeof sql<{ code: string }>>) => async (codes: string[]) =>
  new Set((await q(codes).execute(trx)).rows.map((r) => r.code));

export const ACCOUNT_FLAGS = ['track_partner', 'track_cost_item', 'track_department', 'track_contract', 'track_employee', 'track_cashflow',
  'is_foreign_currency', 'track_product', 'track_internal_debt', 'is_vat', 'is_debt', 'is_loan', 'always_increase', 'is_ledger', 'is_cost'] as const;
