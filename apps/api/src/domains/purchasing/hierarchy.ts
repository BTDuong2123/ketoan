/** Phân cấp kho tổng, chi nhánh, shop. */
import { z } from 'zod';
import { type Db } from '../../db/client.js';
import { Errors } from '../../core/errors.js';

/* ------------------------------------------------------------------ phân cấp */

export interface WarehouseInfo { code: string; name: string; isDefault: boolean; isActive: boolean; isPromo: boolean }

export interface BranchNode { id: string; code: string; name: string; level: '' | 'branch' | 'shop'; parentCode: string | null; isActive: boolean; warehouses: WarehouseInfo[] }

export async function hierarchy(trx: Db, tenantId: string): Promise<{ branches: BranchNode[] }> {
  const [rows, whs] = await Promise.all([
    trx.selectFrom('branches as b').leftJoin('branches as p', 'p.id', 'b.parent_id').select(['b.id', 'b.code', 'b.name', 'b.level', 'b.is_active', 'p.code as parent_code']).where('b.tenant_id', '=', tenantId).orderBy('b.code').execute(),
    trx.selectFrom('warehouses').select(['branch_id', 'code', 'name', 'is_default', 'is_active', 'is_promo']).where('tenant_id', '=', tenantId).orderBy('code').execute(),
  ]);
  const byBranch = new Map<string, WarehouseInfo[]>();
  for (const w of whs) (byBranch.get(String(w.branch_id)) ?? byBranch.set(String(w.branch_id), []).get(String(w.branch_id))!).push({ code: w.code, name: w.name, isDefault: w.is_default, isActive: w.is_active, isPromo: w.is_promo });
  return { branches: rows.map((r) => ({ id: String(r.id), code: r.code, name: r.name, level: (r.level || '') as BranchNode['level'], parentCode: r.parent_code ?? null, isActive: r.is_active, warehouses: byBranch.get(String(r.id)) ?? [] })) };
}

export const hierarchySaveSchema = z.object({
  items: z.array(z.object({ code: z.string().trim().min(1), level: z.enum(['', 'branch', 'shop']), parentCode: z.string().trim().nullable().optional() })).min(1).max(5000),
});

/** Lưu phân cấp: chỉ 2 cấp — cha phải là chi nhánh cha, chi nhánh cha không có cha, shop phải có cha. */
export async function saveHierarchy(trx: Db, tenantId: string, items: z.infer<typeof hierarchySaveSchema>['items']) {
  const all = await trx.selectFrom('branches').select(['id', 'code', 'level']).where('tenant_id', '=', tenantId).execute();
  const byCode = new Map(all.map((b) => [b.code, b]));
  const level = new Map(all.map((b) => [b.code, b.level]));
  for (const it of items) level.set(it.code, it.level);
  for (const it of items) {
    if (!byCode.has(it.code)) throw Errors.validation(`Không có chi nhánh ${it.code}`);
    if (it.level === 'shop') {
      if (!it.parentCode) throw Errors.validation(`Shop ${it.code}: chọn chi nhánh cha`);
      if (!byCode.has(it.parentCode)) throw Errors.validation(`Không có chi nhánh cha ${it.parentCode}`);
      if (level.get(it.parentCode) !== 'branch') throw Errors.validation(`${it.parentCode} không phải chi nhánh cha (chỉ 2 cấp: chi nhánh cha → shop)`);
      if (it.parentCode === it.code) throw Errors.validation(`Chi nhánh ${it.code} không làm cha của chính nó`);
    }
  }
  for (const it of items) {
    if (it.level !== 'branch') continue;
    // Thôi làm shop của ai → bỏ cha; chi nhánh cha đổi về chưa xếp / shop thì các shop của nó thành chưa xếp (chặn ở dưới).
  }
  const demoted = items.filter((it) => it.level !== 'branch' && byCode.get(it.code)?.level === 'branch').map((it) => byCode.get(it.code)!.id);
  if (demoted.length) {
    const kids = await trx.selectFrom('branches').select('code').where('tenant_id', '=', tenantId).where('parent_id', 'in', demoted).execute();
    const moving = new Set(items.map((i) => i.code));
    const stuck = kids.filter((k) => !moving.has(k.code));
    if (stuck.length) throw Errors.validation(`Chi nhánh cha còn ${stuck.length} shop (${stuck.slice(0, 5).map((k) => k.code).join(', ')}…) — chuyển các shop sang chi nhánh khác trước`);
  }
  for (const it of items) {
    const parentId = it.level === 'shop' ? byCode.get(it.parentCode!)!.id : null;
    await trx.updateTable('branches').set({ level: it.level, parent_id: parentId }).where('tenant_id', '=', tenantId).where('code', '=', it.code).execute();
  }
  return { saved: items.length };
}

/** Tự xếp theo mã: "xx000" = chi nhánh cha, mã 5 số cùng 2 số đầu = shop của nó. overwrite = xếp lại cả chi nhánh đã xếp. */
export async function autoArrange(trx: Db, tenantId: string, overwrite = false) {
  const all = await trx.selectFrom('branches').select(['id', 'code', 'level', 'parent_id']).where('tenant_id', '=', tenantId).execute();
  const parents = new Map<string, string>();
  const items: { code: string; level: 'branch' | 'shop'; parentCode?: string }[] = [];
  for (const b of all) if (/^\d{2}000$/.test(b.code) && (overwrite || !b.level || b.level === 'branch')) { parents.set(b.code.slice(0, 2), b.code); if (b.level !== 'branch') items.push({ code: b.code, level: 'branch' }); }
  for (const b of all) {
    if (/^\d{2}000$/.test(b.code) || !/^\d{5}/.test(b.code)) continue;
    if (!overwrite && b.level) continue;
    const p = parents.get(b.code.slice(0, 2));
    if (p) items.push({ code: b.code, level: 'shop', parentCode: p });
  }
  if (!items.length) return { saved: 0 };
  return saveHierarchy(trx, tenantId, items);
}

/** Cây của một chi nhánh cha: cha + shop + kho. */
export async function treeOf(trx: Db, tenantId: string, parentCode: string) {
  const { branches } = await hierarchy(trx, tenantId);
  const parent = branches.find((b) => b.code === parentCode);
  if (!parent) throw Errors.notFound(`chi nhánh ${parentCode}`);
  if (parent.level !== 'branch') throw Errors.validation(`${parentCode} chưa là chi nhánh cha — xếp ở màn Phân cấp chi nhánh – shop (MH15)`);
  const shops = branches.filter((b) => b.parentCode === parentCode && b.level === 'shop');
  return { parent, shops, all: [parent, ...shops] };
}

export const defaultWh = (b: BranchNode) => b.warehouses.find((w) => w.isDefault)?.code ?? b.warehouses[0]?.code ?? '';
