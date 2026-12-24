/** Quay về dữ liệu gốc: đối tượng phân tích, lý do, tài khoản. */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { sql } from 'kysely';
import type { Db } from '../../db/client.js';
import type { DimensionKind } from '@ketoan/contracts';
import { SEEDS_DIR } from '../../db/paths.js';
import { type RestoreResult, empty, dropExtras, stableJson, ACCOUNT_FLAGS } from './restore-common.js';
import { readSeed, splitCsv } from './seed-files.js';

/* ------------------------------------------------------------------ khoản mục, bộ phận */
interface SeedDim { code: string; name: string; parent_code: string | null; note?: string; address?: string; phone?: string; is_active: boolean; extra?: Record<string, unknown> }

export async function restoreDimension(trx: Db, tenantId: string, kind: DimensionKind, file: string): Promise<RestoreResult> {
  const res = empty();
  const rows = readSeed<SeedDim>(file).rows;
  const have = new Map((await trx.selectFrom('dimensions').select(['code', 'name', 'parent_code', 'note', 'extra', 'is_active']).where('tenant_id', '=', tenantId).where('kind', '=', kind).execute()).map((d) => [d.code, d]));
  for (const r of rows) {
    const extra: Record<string, unknown> = kind === 'department' ? { address: r.address ?? '', phone: r.phone ?? '' } : r.extra ?? {};
    const cur = have.get(r.code);
    if (!cur) {
      await trx.insertInto('dimensions').values({ tenant_id: tenantId, kind, code: r.code, name: r.name, parent_code: r.parent_code, note: r.note ?? '', extra: JSON.stringify(extra), is_active: r.is_active }).execute();
      res.added++;
    } else {
      const merged = { ...((cur.extra ?? {}) as Record<string, unknown>), ...extra };
      if (cur.name !== r.name || (cur.parent_code ?? null) !== r.parent_code || cur.note !== (r.note ?? '') || cur.is_active !== r.is_active || JSON.stringify(merged) !== JSON.stringify(cur.extra ?? {})) {
        await trx.updateTable('dimensions').set({ name: r.name, parent_code: r.parent_code, note: r.note ?? '', is_active: r.is_active, extra: JSON.stringify(merged) })
          .where('tenant_id', '=', tenantId).where('kind', '=', kind).where('code', '=', r.code).execute();
        res.updated++;
      }
    }
  }
  const keep = new Set(rows.map((r) => r.code));
  await dropExtras(res, [...have.keys()].filter((c) => !keep.has(c)), (c) => have.get(c)!.is_active, () => usedDimensionCodes(trx, tenantId, kind, [...have.keys()].filter((c) => !keep.has(c))),
    (c) => trx.updateTable('dimensions').set({ is_active: false }).where('tenant_id', '=', tenantId).where('kind', '=', kind).where('code', '=', c).execute(),
    (c) => trx.deleteFrom('dimensions').where('tenant_id', '=', tenantId).where('kind', '=', kind).where('code', '=', c).execute());
  if (kind === 'department') {
    // Chi nhánh chưa gắn bộ phận: gắn theo quy ước BH + 5 số đầu của mã chi nhánh nếu bộ phận đó có trong danh mục.
    const r = await sql`
      UPDATE branches b SET department_code = 'BH' || left(b.code, 5)
       WHERE b.tenant_id = ${tenantId} AND b.department_code IS NULL AND b.code ~ '^[0-9]{5}'
         AND EXISTS (SELECT 1 FROM dimensions d WHERE d.tenant_id = b.tenant_id AND d.kind = 'department' AND d.code = 'BH' || left(b.code, 5))`.execute(trx);
    const n = Number(r.numAffectedRows ?? 0);
    if (n) res.warnings.push(`Đã gắn bộ phận cho ${n} chi nhánh theo quy ước BH + mã cửa hàng`);
    const left = await trx.selectFrom('branches').select('code').where('tenant_id', '=', tenantId).where('is_active', '=', true).where('department_code', 'is', null).execute();
    if (left.length) res.warnings.push(`${left.length} chi nhánh chưa gắn bộ phận (${left.slice(0, 10).map((b) => b.code).join(', ')}${left.length > 10 ? '…' : ''}): gắn ở danh mục Chi nhánh`);
  }
  return res;
}

/** Trường chiều phân tích trên dòng sổ (dims) và cột trên thẻ tài sản, định mức của từng loại danh mục. */
const DIM_USES: Record<DimensionKind, { dims?: string; assetCol?: string; normCol?: string }> = {
  cost_item: { dims: 'costItem', assetCol: 'cost_item_code', normCol: 'cost_item_code' },
  department: { dims: 'department', assetCol: 'department_code', normCol: 'department_code' },
  contract: { dims: 'contract', assetCol: 'contract_code' },
  employee: { dims: 'employee' },
  case: { dims: 'case' },
  project: { dims: 'project' },
  capital_source: { dims: 'capitalSource' },
  tool_group: { assetCol: 'tool_group_code' },
  usage_purpose: { assetCol: 'usage_purpose_code' },
};

/** Mã chiều phân tích đang được dùng: sổ cái, thẻ tài sản, định mức, chi nhánh, lý do, lịch hợp đồng, mã con. */
export async function usedDimensionCodes(trx: Db, tenantId: string, kind: DimensionKind, codes: string[]): Promise<Set<string>> {
  if (!codes.length) return new Set();
  const u = DIM_USES[kind];
  const parts = [sql`SELECT d.parent_code AS code FROM dimensions d WHERE d.tenant_id = ${tenantId} AND d.kind = ${kind} AND d.parent_code = ANY(${codes}::text[])`];
  if (u.dims) parts.push(sql`SELECT DISTINCT l.dims->>${u.dims} FROM ledger_lines l WHERE l.tenant_id = ${tenantId} AND l.dims->>${u.dims} = ANY(${codes}::text[])`);
  if (u.assetCol) parts.push(sql`SELECT a.${sql.ref(u.assetCol)} FROM assets a WHERE a.tenant_id = ${tenantId} AND a.${sql.ref(u.assetCol)} = ANY(${codes}::text[])`);
  if (u.normCol) parts.push(sql`SELECT n.${sql.ref(u.normCol)} FROM cost_norms n WHERE n.tenant_id = ${tenantId} AND n.${sql.ref(u.normCol)} = ANY(${codes}::text[])`);
  if (kind === 'department') parts.push(sql`SELECT b.department_code FROM branches b WHERE b.tenant_id = ${tenantId} AND b.department_code = ANY(${codes}::text[])`);
  if (kind === 'cost_item') parts.push(sql`SELECT r.flags->>'costItem' FROM posting_reasons r WHERE r.tenant_id = ${tenantId} AND r.flags->>'costItem' = ANY(${codes}::text[])`);
  if (kind === 'contract') parts.push(sql`SELECT s.contract_code FROM contract_schedules s WHERE s.tenant_id = ${tenantId} AND s.contract_code = ANY(${codes}::text[])`);
  const res = await sql<{ code: string }>`${sql.join(parts, sql` UNION `)}`.execute(trx);
  return new Set(res.rows.map((r) => r.code));
}

interface SeedReason { code: string; name: string; kind: string; counter_account: string | null; revenue_account: string | null; expense_account: string | null; cashflow_code: string | null; is_active: boolean; flags: Record<string, unknown> }

export async function restoreReasons(trx: Db, tenantId: string): Promise<RestoreResult> {
  const res = empty();
  const rows = readSeed<SeedReason>('posting-reasons.jsonl').rows;
  const accounts = new Set((await trx.selectFrom('accounts').select('code').where('tenant_id', '=', tenantId).execute()).map((a) => a.code));
  const have = new Map((await trx.selectFrom('posting_reasons').selectAll().where('tenant_id', '=', tenantId).execute()).map((r) => [r.code, r]));
  const missing = new Set<string>();
  for (const r of rows) {
    // Tài khoản chưa có trong hệ thống tài khoản: bỏ trống (báo lại) để không hỏng ràng buộc.
    const ok = (a: string | null) => { if (a && !accounts.has(a)) { missing.add(`${r.code} → ${a}`); return null; } return a; };
    const values = { name: r.name, kind: r.kind, counter_account: ok(r.counter_account), revenue_account: ok(r.revenue_account), expense_account: ok(r.expense_account), cashflow_code: r.cashflow_code, flags: JSON.stringify(r.flags), is_active: r.is_active };
    const cur = have.get(r.code);
    if (cur) {
      // Chỉ ghi (và đếm "cập nhật") lý do thật sự khác tệp gốc.
      const same = cur.name === values.name && cur.kind === values.kind && cur.counter_account === values.counter_account && cur.revenue_account === values.revenue_account
        && cur.expense_account === values.expense_account && cur.cashflow_code === values.cashflow_code && cur.is_active === values.is_active && stableJson(cur.flags) === stableJson(r.flags);
      if (same) continue;
      await trx.updateTable('posting_reasons').set(values).where('tenant_id', '=', tenantId).where('code', '=', r.code).execute();
      res.updated++;
    } else {
      await trx.insertInto('posting_reasons').values({ tenant_id: tenantId, code: r.code, ...values }).execute();
      res.added++;
    }
  }
  const keep = new Set(rows.map((r) => r.code));
  const extra = [...have.keys()].filter((c) => !keep.has(c));
  if (extra.length) {
    const used = new Set((await trx.selectFrom('ledger_entries').select('reason_code').distinct().where('tenant_id', '=', tenantId).where('reason_code', 'in', extra).execute()).map((r) => r.reason_code));
    for (const c of extra) {
      if (used.has(c)) { await trx.updateTable('posting_reasons').set({ is_active: false }).where('tenant_id', '=', tenantId).where('code', '=', c).execute(); res.deactivated++; }
      else { await trx.deleteFrom('posting_reasons').where('tenant_id', '=', tenantId).where('code', '=', c).execute(); res.removed++; }
    }
  }
  if (missing.size) res.warnings.push(`Lý do trỏ tới tài khoản chưa có trong hệ thống tài khoản (đã để trống, khai thêm tài khoản rồi sửa lý do): ${[...missing].join('; ')}`);
  return res;
}

/* ------------------------------------------------------------------ tài khoản ngầm định, theo dõi chiều của tài khoản */
export async function restoreDefaults(trx: Db, tenantId: string): Promise<RestoreResult> {
  const res = empty();
  const rows = readSeed<{ key: string; account_code: string }>('default-accounts.jsonl').rows;
  const have = new Map((await trx.selectFrom('posting_defaults').selectAll().where('tenant_id', '=', tenantId).execute()).map((d) => [d.key, d.account_code]));
  for (const r of rows) {
    if (!have.has(r.key)) { await trx.insertInto('posting_defaults').values({ tenant_id: tenantId, key: r.key, account_code: r.account_code }).execute(); res.added++; }
    else if (have.get(r.key) !== r.account_code) { await trx.updateTable('posting_defaults').set({ account_code: r.account_code }).where('tenant_id', '=', tenantId).where('key', '=', r.key).execute(); res.updated++; }
  }
  return res;
}

/**
 * Hệ thống tài khoản: tên, tên tiếng Anh, tính chất (dư Nợ / Có / lưỡng tính) và mọi cờ theo dõi, tính chất theo tệp gốc.
 * Tài khoản còn thiếu được thêm khi tài khoản mẹ đã là tài khoản tổng hợp; không xoá tài khoản đơn vị tự thêm.
 * Luật thêm: tài khoản lãi lỗ (loại 5 – 8) luôn theo dõi bộ phận; tài khoản chi tiết 641x, 642x luôn theo dõi khoản mục.
 */
export async function restoreAccountTracking(trx: Db, tenantId: string): Promise<RestoreResult> {
  const res = empty();
  const text = readFileSync(path.join(SEEDS_DIR, 'accounts.csv'), 'utf8');
  const [header, ...lines] = text.split(/\r?\n/).filter(Boolean).map(splitCsv);
  const col = (r: string[], name: string) => r[header!.indexOf(name)] ?? '';
  const have = new Map((await trx.selectFrom('accounts').selectAll().where('tenant_id', '=', tenantId).execute()).map((a) => [a.code, a]));
  for (const r of lines) {
    const code = col(r, 'code');
    const posting = col(r, 'is_posting') === '1';
    const patch: Record<string, unknown> = { name: col(r, 'name'), name_en: col(r, 'name_en') || null, normal_side: col(r, 'normal_side') || 'debit' };
    for (const k of ACCOUNT_FLAGS) patch[k] = col(r, k) === '1';
    if (posting && /^64[12]/.test(code)) patch.track_cost_item = true;
    if (/^[5-8]/.test(code)) patch.track_department = true;
    const cur = have.get(code);
    if (!cur) {
      const parentCode = col(r, 'parent_code') || null;
      const parent = parentCode ? have.get(parentCode) : undefined;
      if (parentCode && (!parent || parent.is_posting)) { res.warnings.push(`Tài khoản ${code} chưa có: tài khoản mẹ ${parentCode} ${parent ? 'đang ghi sổ trực tiếp' : 'chưa có'}, thêm ở danh mục Tài khoản`); continue; }
      const row = await trx.insertInto('accounts').values({ tenant_id: tenantId, code, parent_code: parentCode, level: parent ? parent.level + 1 : 1, is_posting: posting, ...(patch as { name: string }) }).returningAll().executeTakeFirstOrThrow();
      have.set(code, row);
      res.added++;
      continue;
    }
    if (Object.entries(patch).some(([k, v]) => (cur as Record<string, unknown>)[k] !== v)) {
      await trx.updateTable('accounts').set(patch).where('tenant_id', '=', tenantId).where('code', '=', code).execute();
      res.updated++;
    }
  }
  return res;
}
