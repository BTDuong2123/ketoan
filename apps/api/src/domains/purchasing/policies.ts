/** Chính sách nhà cung cấp: dữ liệu vào, đọc, ghi, xoá. */
import { sql } from 'kysely';
import { z } from 'zod';
import { unitsOf } from './purchase-prices.js';
import { type Policy, type PolicyKind } from '@ketoan/contracts/purchasing';
import { type Db } from '../../db/client.js';
import { Errors } from '../../core/errors.js';
import { termSchema, day } from './store-common.js';

/* ------------------------------------------------------------------ chính sách */

export const POLICY_KINDS: PolicyKind[] = ['trade_discount', 'item_discount', 'qty_tier', 'payment_discount', 'promo_gift', 'period_rebate', 'target_rebate', 'stage_rebate', 'credit_limit', 'payment_term', 'supply_target', 'lot_tracking', 'gift_budget', 'contract'];

const num = z.number().finite().min(0);
export const pct = z.number().finite().min(0).max(100);

/** Khuôn quy tắc từng loại — kế toán nhập bằng form, máy chủ vẫn kiểm. */
export const RULE_SCHEMAS: Record<PolicyKind, z.ZodType> = {
  trade_discount: z.union([z.object({ pct }), z.object({ amount: num })]),
  // Bảng nhiều mã: mỗi dòng một mã (một mã nhiều dòng khi khác ĐVT / SL tối thiểu); % hoặc giảm tiền trên 1 ĐVT.
  item_discount: z.object({ items: z.array(z.object({ sku: z.string().trim().min(1).max(64), pct: pct.optional(), amount: num.optional(), unit: z.string().trim().max(32).optional(), minQty: num.optional(), note: z.string().max(200).optional() })
    .refine((i) => Boolean(i.pct) !== Boolean(i.amount), { message: 'mỗi dòng ghi % chiết khấu HOẶC số tiền giảm (một trong hai, lớn hơn 0)' })).min(1).max(10000)
    .superRefine((items, ctx) => { const seen = new Map<string, number>(); items.forEach((i, n) => { const k = `${i.sku}|${(i.unit ?? '').toLowerCase()}|${i.minQty ?? 0}`; if (seen.has(k)) ctx.addIssue({ code: 'custom', path: [n], message: `dòng ${n + 1} trùng dòng ${seen.get(k)! + 1} (${i.sku})` }); else seen.set(k, n); }); }) }),
  qty_tier: z.object({ tiers: z.array(z.object({ from: num, pct })).min(1) }),
  payment_discount: z.object({ pct }),
  // Mua X tặng Y: dạng bảng nhiều dòng (items, có ĐVT) hoặc dạng cũ một dòng (buy / get / giftSku).
  promo_gift: z.union([
    z.object({ splitIntoCost: z.boolean(), items: z.array(z.object({
      sku: z.string().trim().min(1, 'thiếu mã hàng mua'), buyQty: z.number().positive('SL mua phải lớn hơn 0'), buyUnit: z.string().trim().default(''),
      giftSku: z.string().trim().default(''), getQty: z.number().positive('SL tặng phải lớn hơn 0'), getUnit: z.string().trim().default(''),
      repeat: z.boolean().optional(), apply: z.enum(['exclusive']).optional(), note: z.string().max(300).optional(),
    })).min(1, 'thêm ít nhất một dòng mua – tặng').max(5000) }),
    z.object({ buy: z.number().int().positive(), get: z.number().int().positive(), giftSku: z.string().default(''), splitIntoCost: z.boolean() }),
  ]),
  period_rebate: z.object({ period: z.enum(['month', 'quarter', 'year']), tiers: z.array(z.object({ from: num, pct })).min(1), vatPct: z.number().optional() }),
  target_rebate: z.object({ period: z.enum(['month', 'quarter', 'year']), target: z.number().positive(), tiers: z.array(z.object({ fromPct: num, pct })).min(1) }),
  stage_rebate: z.object({ mode: z.enum(['stage', 'cumulative']), stages: z.array(z.object({ from: z.number().int().min(1).max(31), to: z.number().int().min(1).max(31), min: num, pct: pct.optional(), amount: num.optional() })).min(1) }),
  credit_limit: z.object({ limit: z.number().positive(), warnPct: pct.default(90), branches: z.record(z.string(), num).default({}) }),
  payment_term: termSchema,
  supply_target: z.object({ period: z.string().regex(/^\d{4}-\d{2}$/), branches: z.record(z.string(), num) }),
  lot_tracking: z.object({ required: z.boolean().default(true) }),
  gift_budget: z.object({ program: z.string().trim().min(1), amount: z.number().positive() }),
  contract: z.object({ no: z.string().trim().min(1).max(64), signedOn: day.optional(), note: z.string().trim().max(500).optional() }),
};

export const policyInputSchema = z.object({
  code: z.string().trim().min(1).max(64),
  kind: z.enum(POLICY_KINDS as [PolicyKind, ...PolicyKind[]]),
  name: z.string().trim().min(1).max(255),
  scope: z.object({ partnerCode: z.string().optional(), brandCode: z.string().optional(), sku: z.string().optional(), branchCode: z.string().optional() }).default({}),
  validFrom: day.optional().nullable(),
  validTo: day.optional().nullable(),
  priority: z.number().int().default(0),
  isActive: z.boolean().default(true),
  rule: z.record(z.string(), z.unknown()),
}).superRefine((p, ctx) => {
  const r = RULE_SCHEMAS[p.kind].safeParse(p.rule);
  if (!r.success) ctx.addIssue({ code: 'custom', path: ['rule'], message: `Nội dung chính sách chưa đúng: ${r.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; ')}` });
  if (p.kind === 'credit_limit') {
    const rule = p.rule as { limit?: number; branches?: Record<string, number> };
    const sum = Object.values(rule.branches ?? {}).reduce((a, b) => a + b, 0);
    if (rule.limit && sum > rule.limit) ctx.addIssue({ code: 'custom', path: ['rule'], message: `Tổng phân bổ chi nhánh ${sum.toLocaleString('vi-VN')} vượt hạn mức tổng ${rule.limit.toLocaleString('vi-VN')}` });
  }
  if (p.validFrom && p.validTo && p.validTo < p.validFrom) ctx.addIssue({ code: 'custom', path: ['validTo'], message: 'Ngày hết hiệu lực trước ngày bắt đầu' });
});

export type PolicyInput = z.infer<typeof policyInputSchema>;

export async function listPolicies(trx: Db, tenantId: string, opts: { exclude?: PolicyKind[] } = {}): Promise<Policy[]> {
  let q = trx.selectFrom('purchase_policies').selectAll().where('tenant_id', '=', tenantId);
  if (opts.exclude?.length) q = q.where('kind', 'not in', opts.exclude);
  const rows = await q.orderBy('kind').orderBy('code').execute();
  return rows.map((r) => ({
    id: String(r.id), code: r.code, kind: r.kind as PolicyKind, name: r.name, scope: (r.scope ?? {}) as Policy['scope'],
    validFrom: r.valid_from ? String(r.valid_from).slice(0, 10) : undefined, validTo: r.valid_to ? String(r.valid_to).slice(0, 10) : undefined,
    priority: r.priority, isActive: r.is_active, rule: (r.rule ?? {}) as Record<string, unknown>,
    createdBy: r.created_by, createdAt: new Date(r.created_at as unknown as string).toISOString(), updatedBy: r.updated_by, updatedAt: new Date(r.updated_at as unknown as string).toISOString(),
  }));
}

/**
 * Xoá chính sách: chỉ khi CHƯA áp vào chứng từ nào còn hiệu lực (vết tính policyTrace, chương trình KM trên dòng hàng,
 * phiếu thưởng). Đã áp thì giữ để tra lại cách tính phiếu cũ — tắt "Áp dụng" để ngừng.
 */
export async function deletePolicy(trx: Db, tenantId: string, id: string): Promise<Policy> {
  const p = (await listPolicies(trx, tenantId)).find((x) => x.id === id);
  if (!p) throw Errors.notFound(`chính sách #${id}`);
  const used = await trx.selectFrom('purchase_documents').select(['doc_no']).where('tenant_id', '=', tenantId).where('status', '<>', 'cancelled')
    .where((eb) => eb.or([
      sql<boolean>`data->'policyTrace' @> ${JSON.stringify([{ policy: p.code }])}::jsonb`,
      sql<boolean>`data->'lines' @> ${JSON.stringify([{ program: p.code }])}::jsonb`,
      sql<boolean>`data->'rebate'->>'policyCode' = ${p.code}`,
    ])).limit(5).execute();
  if (used.length) throw Errors.conflict(`Chính sách ${p.code} đã áp vào phiếu ${used.map((u) => u.doc_no).join(', ')}${used.length === 5 ? '…' : ''} — không xoá được (phiếu cũ cần tra lại cách tính). Bỏ tích "Áp dụng" để ngừng.`);
  await trx.deleteFrom('purchase_policies').where('tenant_id', '=', tenantId).where('id', '=', id).execute();
  return p;
}

/**
 * Mua X tặng Y dạng bảng: kiểm mã + ĐVT có trong danh mục, rồi ghi kèm tỉ lệ quy đổi ĐVT của mã mua / mã tặng (buyRatios /
 * giftRatios) để bộ máy quy mọi ĐVT trên phiếu về ĐVT nhỏ nhất mà không phải tra danh mục.
 */
async function withGiftRatios(trx: Db, tenantId: string, p: PolicyInput): Promise<PolicyInput> {
  if (p.kind !== 'promo_gift' || !Array.isArray(p.rule.items)) return p;
  const items = p.rule.items as { sku: string; buyUnit: string; giftSku: string; getUnit: string }[];
  const units = await unitsOf(trx, tenantId, items.flatMap((i) => [i.sku, i.giftSku]).filter(Boolean));
  const ratios = (sku: string) => Object.fromEntries((units[sku] ?? []).map((u) => [u.unit.trim().toLowerCase(), u.ratio]));
  const problems: string[] = [];
  const out = items.map((it, i) => {
    const gift = it.giftSku || it.sku;
    const has = (sku: string, u: string) => !u || (units[sku] ?? []).some((x) => x.unit.trim().toLowerCase() === u.trim().toLowerCase());
    if (!units[it.sku]?.length) problems.push(`Dòng ${i + 1}: mã mua ${it.sku} chưa có trong danh mục mặt hàng`);
    else if (!has(it.sku, it.buyUnit)) problems.push(`Dòng ${i + 1}: mã ${it.sku} không có ĐVT "${it.buyUnit}"`);
    if (it.giftSku && !units[it.giftSku]?.length) problems.push(`Dòng ${i + 1}: mã tặng ${it.giftSku} chưa có trong danh mục mặt hàng`);
    else if (units[gift]?.length && !has(gift, it.getUnit)) problems.push(`Dòng ${i + 1}: mã ${gift} không có ĐVT "${it.getUnit}"`);
    return { ...it, buyRatios: ratios(it.sku), ...(it.giftSku && it.giftSku !== it.sku ? { giftRatios: ratios(it.giftSku) } : {}) };
  });
  if (problems.length) throw Errors.validation(problems.slice(0, 10).join('; ') + (problems.length > 10 ? ` … (+${problems.length - 10})` : ''));
  return { ...p, scope: { ...p.scope, sku: undefined }, rule: { ...p.rule, items: out } };
}

export async function savePolicy(trx: Db, tenantId: string, actor: string, input: PolicyInput, id?: string, isDemo = false): Promise<string> {
  const p = await withGiftRatios(trx, tenantId, input);
  const values = {
    code: p.code, kind: p.kind, name: p.name, scope: JSON.stringify(Object.fromEntries(Object.entries(p.scope).filter(([, x]) => x))),
    valid_from: p.validFrom ?? null, valid_to: p.validTo ?? null, priority: p.priority, rule: JSON.stringify(p.rule), is_active: p.isActive, updated_by: actor, updated_at: new Date(),
  };
  const dup = await trx.selectFrom('purchase_policies').select('id').where('tenant_id', '=', tenantId).where('code', '=', p.code).executeTakeFirst();
  if (dup && String(dup.id) !== id) throw Errors.conflict(`Mã chính sách ${p.code} đã có`);
  if (id) {
    const r = await trx.updateTable('purchase_policies').set(values).where('tenant_id', '=', tenantId).where('id', '=', id).returning('id').executeTakeFirst();
    if (!r) throw Errors.notFound('chính sách');
    return String(r.id);
  }
  return String((await trx.insertInto('purchase_policies').values({ tenant_id: tenantId, is_demo: isDemo, created_by: actor, ...values }).returning('id').executeTakeFirstOrThrow()).id);
}
