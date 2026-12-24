/**
 * TỒN MAX → CHUYỂN HÀNG SHOP → ĐẶT MUA theo chi nhánh cha (docs/business/09-max-stock-ordering.md).
 *
 *   Phân cấp      chi nhánh cha (level branch, có kho tổng) → shop (level shop, parent_id) — 2 cấp
 *   Tồn max       stock_levels (chi nhánh, kho, mã) · cài riêng mã stock_sku_settings
 *   Số liệu       tồn theo kho, bán theo ngày, đi đường (cặp phiếu chuyển), chưa nhập kho (đơn đặt đang mở) — từ inventory_movements
 *   Công thức     order_formulas (một chi nhánh cha một công thức) → phân tích đặt hàng
 *   Chuyển shop   đề xuất (max − tồn − đi đường − đã đề nghị, làm tròn thùng, giới hạn tồn kho) → transfer_requests
 *   Đăng ký max   stock_max_requests (mã có sẵn / hàng mới), duyệt = ghi stock_levels
 */
import { sql } from 'kysely';
import { z } from 'zod';
import { type Db } from '../../db/client.js';
import { Errors } from '../../core/errors.js';
import { treeOf, defaultWh } from './hierarchy.js';
import { nextCode, json } from './max-stock-common.js';

export { hierarchy, hierarchySaveSchema, saveHierarchy, autoArrange, treeOf, type WarehouseInfo, type BranchNode } from './hierarchy.js';
export { inTransitRows, listLevels, levelInputSchema, saveLevels, listSkuSettings, skuSettingSchema, saveSkuSettings, getFormula, formulaSchema, saveFormula, type LevelRow, type LevelInput, type SkuSetting } from './max-stock-data.js';
export { orderAnalysis, maxBoard, transferSuggest, type AnalysisRow, type FamilyMember, type MaxBoardRow } from './order-suggestions.js';
export { maxRequestSchema, listMaxRequests, getMaxRequest, saveMaxRequest, approveMaxRequest, cancelMaxRequest, maxRequestSuggest, type MaxRequestDto } from './max-requests.js';

/* ------------------------------------------------------------------ đề nghị chuyển hàng đã chốt */

const transferLineSchema = z.object({ sku: z.string().min(1), name: z.string().default(''), unit: z.string().default(''), qty: z.number().positive(), pack: z.number().positive().optional(), packUnit: z.string().optional(), note: z.string().max(300).optional() });

export const transferCreateSchema = z.object({
  fromBranch: z.string().min(1), fromWarehouse: z.string().default(''), note: z.string().max(500).default(''),
  shops: z.array(z.object({ toBranch: z.string().min(1), toWarehouse: z.string().default(''), lines: z.array(transferLineSchema).min(1).max(5000) })).min(1).max(500),
});

export async function createTransferRequests(trx: Db, tenantId: string, actor: string, body: z.infer<typeof transferCreateSchema>) {
  const tree = await treeOf(trx, tenantId, body.fromBranch);
  const code = await nextCode(trx, tenantId, 'transfer_requests', 'DNC');
  const out: string[] = [];
  for (const [i, s] of body.shops.entries()) {
    const shop = tree.shops.find((x) => x.code === s.toBranch);
    if (!shop) throw Errors.validation(`${s.toBranch} không phải shop của ${body.fromBranch}`);
    const c = code(i + 1);
    await trx.insertInto('transfer_requests').values({ tenant_id: tenantId, code: c, from_branch: body.fromBranch, from_warehouse: body.fromWarehouse || defaultWh(tree.parent), to_branch: s.toBranch, to_warehouse: s.toWarehouse || defaultWh(shop), note: body.note, data: JSON.stringify({ lines: s.lines }), created_by: actor }).execute();
    out.push(c);
  }
  return { codes: out };
}

export async function listTransferRequests(trx: Db, tenantId: string, f: { from?: string; to?: string; status?: string; branchCode?: string }) {
  let q = trx.selectFrom('transfer_requests').selectAll().where('tenant_id', '=', tenantId);
  if (f.from) q = q.where(sql`created_at::date`, '>=', f.from);
  if (f.to) q = q.where(sql`created_at::date`, '<=', f.to);
  if (f.status) q = q.where('status', 'in', f.status.split(','));
  if (f.branchCode) q = q.where((eb) => eb.or([eb('from_branch', '=', f.branchCode!), eb('to_branch', '=', f.branchCode!)]));
  const rows = await q.orderBy('created_at', 'desc').orderBy('id', 'desc').execute();
  const names = new Map((await trx.selectFrom('branches').select(['code', 'name']).where('tenant_id', '=', tenantId).execute()).map((b) => [b.code, b.name]));
  return rows.map((r) => {
    const lines = json<{ lines?: { sku: string; name: string; unit: string; qty: number; pack?: number; packUnit?: string; note?: string }[] }>(r.data).lines ?? [];
    return { id: String(r.id), code: r.code, fromBranch: r.from_branch, fromName: names.get(r.from_branch) ?? '', fromWarehouse: r.from_warehouse, toBranch: r.to_branch, toName: names.get(r.to_branch) ?? '', toWarehouse: r.to_warehouse,
      status: r.status, note: r.note, lines, lineCount: lines.length, qty: lines.reduce((s, l) => s + l.qty, 0), createdBy: r.created_by, createdAt: new Date(r.created_at as unknown as string).toISOString(),
      doneBy: r.done_by, doneAt: r.done_at ? new Date(r.done_at as unknown as string).toISOString() : null };
  });
}

export async function setTransferStatus(trx: Db, tenantId: string, actor: string, id: string, status: 'done' | 'cancelled' | 'open') {
  const r = await trx.updateTable('transfer_requests').set({ status, done_by: status === 'open' ? '' : actor, done_at: status === 'open' ? null : new Date(), updated_at: new Date() })
    .where('tenant_id', '=', tenantId).where('id', '=', id).returning('code').executeTakeFirst();
  if (!r) throw Errors.notFound('đề nghị chuyển hàng');
  return { code: r.code, status };
}
