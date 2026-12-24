/** Phiếu đăng ký tồn tối đa: gửi, duyệt, huỷ. */
import { sql } from 'kysely';
import { z } from 'zod';
import { canAutoApprove, type MaxRequestItem } from '@ketoan/contracts/purchasing';
import { type Db } from '../../db/client.js';
import { Errors } from '../../core/errors.js';
import { json, nextCode } from './max-stock-common.js';
import { hierarchy, defaultWh } from './hierarchy.js';
import { listLevels, getFormula, type LevelInput, saveLevels } from './max-stock-data.js';
import { maxBoard } from './order-suggestions.js';

/* ------------------------------------------------------------------ phiếu đăng ký tồn max */

const itemSchema = z.object({
  key: z.string().trim().min(1).max(64), sku: z.string().trim().max(64).default(''), name: z.string().trim().max(500).default(''), unit: z.string().trim().max(32).optional(),
  pack: z.number().positive().optional(), supplierSku: z.string().trim().max(64).optional(), partnerCode: z.string().trim().max(64).optional(),
  currentMax: z.number().min(0).optional(), suggestedMax: z.number().min(0).optional(), avgPerDay: z.number().min(0).optional(), windowDays: z.number().int().min(0).optional(),
  proposedMax: z.number().min(0, 'Max đề nghị không âm').optional(), maxByShop: z.record(z.string(), z.number().min(0)).optional(), note: z.string().trim().max(300).optional(),
  applied: z.boolean().optional(),
});

export const maxRequestSchema = z.object({
  kind: z.enum(['existing', 'new_item']).default('existing'),
  branchCode: z.string().trim().min(1), title: z.string().trim().max(200).default(''), note: z.string().trim().max(1000).default(''),
  items: z.array(itemSchema).min(1, 'Phiếu phải có ít nhất một mặt hàng').max(5000),
  submit: z.boolean().default(false), source: z.enum(['erp', 'pos', 'api']).default('erp'),
});

type StoredItem = MaxRequestItem & { applied?: boolean };

function requestDto(r: { id: unknown; code: string; kind: string; branch_code: string; parent_code: string; status: string; title: string; note: string; source: string; data: unknown; created_by: string; approved_by: string; approved_at: unknown; created_at: unknown; updated_at: unknown }, names: Map<string, string>) {
  const items = json<{ items?: StoredItem[] }>(r.data).items ?? [];
  return {
    id: String(r.id), code: r.code, kind: r.kind as 'existing' | 'new_item', branchCode: r.branch_code, branchName: names.get(r.branch_code) ?? '', parentCode: r.parent_code, status: r.status as 'draft' | 'submitted' | 'approved' | 'cancelled',
    title: r.title, note: r.note, source: r.source, items, itemCount: items.length, unlinked: items.filter((i) => !i.sku).length, pendingApply: r.status === 'approved' ? items.filter((i) => !i.applied).length : 0,
    createdBy: r.created_by, approvedBy: r.approved_by, approvedAt: r.approved_at ? new Date(r.approved_at as string).toISOString() : null,
    createdAt: new Date(r.created_at as string).toISOString(), updatedAt: new Date(r.updated_at as string).toISOString(),
  };
}

export type MaxRequestDto = ReturnType<typeof requestDto>;

export async function listMaxRequests(trx: Db, tenantId: string, f: { from?: string; to?: string; status?: string; branchCode?: string; kind?: string }) {
  let q = trx.selectFrom('stock_max_requests').selectAll().where('tenant_id', '=', tenantId);
  if (f.from) q = q.where(sql`created_at::date`, '>=', f.from);
  if (f.to) q = q.where(sql`created_at::date`, '<=', f.to);
  if (f.status) q = q.where('status', 'in', f.status.split(','));
  if (f.kind) q = q.where('kind', '=', f.kind);
  if (f.branchCode) q = q.where((eb) => eb.or([eb('branch_code', '=', f.branchCode!), eb('parent_code', '=', f.branchCode!)]));
  const rows = await q.orderBy('created_at', 'desc').orderBy('id', 'desc').execute();
  const names = new Map((await trx.selectFrom('branches').select(['code', 'name']).where('tenant_id', '=', tenantId).execute()).map((b) => [b.code, b.name]));
  return rows.map((r) => requestDto(r as never, names));
}

export async function getMaxRequest(trx: Db, tenantId: string, id: string) {
  const r = await trx.selectFrom('stock_max_requests').selectAll().where('tenant_id', '=', tenantId).where('id', '=', id).executeTakeFirst();
  if (!r) throw Errors.notFound('phiếu đăng ký tồn max');
  const names = new Map((await trx.selectFrom('branches').select(['code', 'name']).where('tenant_id', '=', tenantId).execute()).map((b) => [b.code, b.name]));
  return requestDto(r as never, names);
}

/** Thêm / sửa phiếu. Mã có sẵn: chi nhánh của phiếu là shop (hoặc chi nhánh cha để đăng ký max kho). Hàng mới: chi nhánh cha. */
export async function saveMaxRequest(trx: Db, tenantId: string, actor: string, body: z.infer<typeof maxRequestSchema>, id?: string) {
  const { branches } = await hierarchy(trx, tenantId);
  const b = branches.find((x) => x.code === body.branchCode);
  if (!b) throw Errors.validation(`Không có chi nhánh ${body.branchCode}`);
  const parentCode = b.level === 'shop' ? b.parentCode ?? '' : b.level === 'branch' ? b.code : '';
  if (body.kind === 'new_item' && b.level !== 'branch') throw Errors.validation('Phiếu hàng mới lập ở chi nhánh cha (bảng mặt hàng × shop)');
  const items: StoredItem[] = body.items.map((i) => ({ ...i }));
  if (body.kind === 'existing') {
    const missing = items.filter((i) => !i.sku);
    if (missing.length) throw Errors.validation(`Phiếu mã có sẵn: dòng "${missing[0]!.name || missing[0]!.key}" chưa có mã — hàng chưa có mã thì lập phiếu hàng mới`);
    const dup = items.find((i, k) => items.findIndex((x) => x.sku === i.sku) !== k);
    if (dup) throw Errors.validation(`Mã ${dup.sku} có 2 dòng trong phiếu`);
    const known = new Set((await trx.selectFrom('products').select('sku').where('tenant_id', '=', tenantId).where('sku', 'in', items.map((i) => i.sku)).execute()).map((r) => r.sku));
    const bad = items.find((i) => !known.has(i.sku));
    if (bad) throw Errors.validation(`Mã ${bad.sku} chưa có trong danh mục mặt hàng`);
    // Ghi lại max hiện tại để duyệt nhìn chênh lệch.
    const wh = defaultWh(b);
    const cur = await listLevels(trx, tenantId, { branchCodes: [b.code], skus: items.map((i) => i.sku) });
    for (const i of items) i.currentMax = cur.find((x) => x.sku === i.sku && x.warehouseCode === wh)?.max ?? 0;
  }
  const status = body.submit ? 'submitted' : 'draft';
  let rid = id;
  if (id) {
    const cur = await trx.selectFrom('stock_max_requests').select(['status', 'kind']).where('tenant_id', '=', tenantId).where('id', '=', id).executeTakeFirst();
    if (!cur) throw Errors.notFound('phiếu đăng ký tồn max');
    if (cur.status === 'cancelled') throw Errors.conflict('Phiếu đã huỷ');
    if (cur.status === 'approved' && body.kind === 'existing') throw Errors.conflict('Phiếu đã duyệt (max đã ghi) — lập phiếu mới để đổi');
    await trx.updateTable('stock_max_requests').set({ kind: body.kind, branch_code: body.branchCode, parent_code: parentCode, ...(body.title ? { title: body.title } : {}), ...(body.note ? { note: body.note } : {}), data: JSON.stringify({ items }), ...(cur.status === 'approved' ? {} : { status }), updated_at: new Date() }).where('id', '=', id).execute();
  } else {
    const code = (await nextCode(trx, tenantId, 'stock_max_requests', 'DKM'))(1);
    rid = String((await trx.insertInto('stock_max_requests').values({ tenant_id: tenantId, code, kind: body.kind, branch_code: body.branchCode, parent_code: parentCode, status, title: body.title || `Đăng ký tồn max ${b.name}`, note: body.note, source: body.source, data: JSON.stringify({ items }), created_by: actor }).returning('id').executeTakeFirstOrThrow()).id);
  }
  // Duyệt tự động: công thức chi nhánh cha có mức lệch cho phép và mọi dòng nằm trong mức.
  if (status === 'submitted' && parentCode && body.kind === 'existing') {
    const { config } = await getFormula(trx, tenantId, parentCode);
    if (canAutoApprove(items, config.autoApprovePct)) return approveMaxRequest(trx, tenantId, `Tự động (lệch ≤ ${config.autoApprovePct}%)`, rid!);
  }
  // Phiếu hàng mới đã duyệt: sửa (gắn mã) thì ghi max cho các dòng vừa có mã.
  const after = await getMaxRequest(trx, tenantId, rid!);
  if (after.status === 'approved') return applyMaxRequest(trx, tenantId, actor, rid!);
  return after;
}

/** Ghi max của các dòng có mã chưa ghi (dòng hàng mới chưa có mã chờ gắn mã). */
async function applyMaxRequest(trx: Db, tenantId: string, actor: string, id: string) {
  const req = await getMaxRequest(trx, tenantId, id);
  const { branches } = await hierarchy(trx, tenantId);
  const items = req.items as StoredItem[];
  const levels: LevelInput[] = [];
  const known = new Set((await trx.selectFrom('products').select('sku').where('tenant_id', '=', tenantId).where('sku', 'in', items.map((i) => i.sku).filter(Boolean).concat([''])).execute()).map((r) => r.sku));
  for (const i of items) {
    if (i.applied || !i.sku || !known.has(i.sku)) continue;
    if (req.kind === 'existing') levels.push({ branchCode: req.branchCode, warehouseCode: '', sku: i.sku, max: i.proposedMax ?? 0, min: 0, note: `Phiếu ${req.code}` });
    else for (const [shop, max] of Object.entries(i.maxByShop ?? {})) if (branches.some((b) => b.code === shop) && max >= 0) levels.push({ branchCode: shop, warehouseCode: '', sku: i.sku, max, min: 0, note: `Phiếu hàng mới ${req.code}` });
    i.applied = true;
  }
  if (levels.length) await saveLevels(trx, tenantId, actor, levels, 'request');
  await trx.updateTable('stock_max_requests').set({ data: JSON.stringify({ items }), updated_at: new Date() }).where('id', '=', id).execute();
  return getMaxRequest(trx, tenantId, id);
}

export async function approveMaxRequest(trx: Db, tenantId: string, actor: string, id: string) {
  const cur = await getMaxRequest(trx, tenantId, id);
  if (cur.status === 'cancelled') throw Errors.conflict('Phiếu đã huỷ');
  if (cur.status === 'approved') throw Errors.conflict('Phiếu đã duyệt');
  await trx.updateTable('stock_max_requests').set({ status: 'approved', approved_by: actor, approved_at: new Date(), updated_at: new Date() }).where('id', '=', id).execute();
  return applyMaxRequest(trx, tenantId, actor, id);
}

export async function cancelMaxRequest(trx: Db, tenantId: string, id: string) {
  const cur = await getMaxRequest(trx, tenantId, id);
  if (cur.status === 'approved' && cur.kind === 'existing') throw Errors.conflict('Phiếu đã duyệt (max đã ghi) — sửa max ở màn Tồn max');
  await trx.updateTable('stock_max_requests').set({ status: 'cancelled', updated_at: new Date() }).where('id', '=', id).execute();
  return getMaxRequest(trx, tenantId, id);
}

/** Gợi ý dòng cho phiếu đăng ký của một shop: mọi mã shop đang có max / có bán / có tồn, kèm bán / ngày và max gợi ý. */
export async function maxRequestSuggest(trx: Db, tenantId: string, branchCode: string) {
  const { branches } = await hierarchy(trx, tenantId);
  const b = branches.find((x) => x.code === branchCode);
  if (!b) throw Errors.validation(`Không có chi nhánh ${branchCode}`);
  const parent = b.level === 'shop' ? b.parentCode : b.level === 'branch' ? b.code : null;
  if (!parent) throw Errors.validation(`${branchCode} chưa xếp vào chi nhánh cha (MH15)`);
  const board = await maxBoard(trx, tenantId, parent, { branchCode });
  return board.rows.map((r) => ({ key: r.sku, sku: r.sku, name: r.name, unit: r.baseUnit, pack: r.pack, currentMax: r.max, suggestedMax: r.suggested, avgPerDay: r.avgPerDay, windowDays: r.windowDays, proposedMax: r.suggested || r.max, onHand: r.onHand, shopMaxSum: r.shopMaxSum }));
}
