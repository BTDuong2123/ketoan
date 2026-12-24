/**
 * Lưu / đọc chứng từ và chính sách mua hàng (bảng purchase_documents, purchase_policies — db/migrations/0010_purchasing.sql).
 * Khuôn trả ra giao diện là PDoc / Policy của '@ketoan/contracts/purchasing' (cùng khuôn bộ máy tính).
 */
import { sql } from 'kysely';
import { z } from 'zod';
import { PURCHASE_KINDS, amountTax, type PDoc } from '@ketoan/contracts/purchasing';
import { toNumber, type Db } from '../../db/client.js';
import { Errors } from '../../core/errors.js';
import { day, code, termSchema } from './store-common.js';
import { withFrozen, type Frozen } from './freeze.js';

export { FREEZE_KINDS, FREEZE_VERSION, freezeOf, withFrozen, type Frozen } from './freeze.js';
export { POLICY_KINDS, RULE_SCHEMAS, policyInputSchema, listPolicies, deletePolicy, savePolicy, type PolicyInput } from './policies.js';
export { db } from '../../db/client.js';

export const lineSchema = z.object({
  lineKey: z.string().trim().min(1).max(64),
  sku: z.string().trim().max(64),
  name: z.string().trim().max(500).default(''),
  unit: z.string().trim().max(32).default(''),
  qty: z.number().finite().min(0),
  price: z.number().finite().min(0).default(0),
  discountPct: z.number().finite().min(0).max(100).optional(),
  discountAmt: z.number().finite().min(0).optional(),
  taxCode: z.string().trim().min(1).max(16).default('V08'),
  lineType: z.enum(['buy', 'gift_seller', 'gift_consumer']).default('buy'),
  lotNo: z.string().trim().max(64).optional(),
  expDate: day.optional(),
  mfgDate: day.optional(),
  program: z.string().trim().max(64).optional(),
  dir: z.enum(['out', 'in']).optional(),
  autoGift: z.boolean().optional(),
  /** Nhãn của mặt hàng — máy chủ ghi lại theo danh mục khi lưu (giá trị gửi lên chỉ dùng khi mã chưa có trong danh mục). */
  brandCode: z.string().trim().max(64).optional(),
  note: z.string().trim().max(500).optional(),
  pack: z.number().finite().positive().optional(),
  supplierSku: z.string().trim().max(64).optional(),
  supplierName: z.string().trim().max(500).optional(),
  barcode: z.string().trim().max(500).optional(),
  newItem: z.boolean().optional(),
  refLineKey: z.string().trim().max(64).optional(),
  stockInfo: z.record(z.string(), z.number().finite()).optional(),
  family: z.array(z.object({ sku: z.string().max(64), kind: z.string().max(80), warehouseStock: z.number().finite(), shopStock: z.number().finite(), shopSales: z.number().finite(), onOrder: z.number().finite(), maxWarehouse: z.number().finite().optional(), maxShop: z.number().finite().optional(), inTransit: z.number().finite().optional(), prevMonthSales: z.number().finite().optional() })).max(50).optional(),
});

/** Khuôn chứng từ gửi lên (thêm / sửa / phân tích). Tổng tiền máy chủ tự tính. */
export const docInputSchema = z.object({
  id: z.string().optional(),
  kind: z.enum(PURCHASE_KINDS as [string, ...string[]]),
  docNo: z.string().trim().max(64).default(''),
  docDate: day,
  branchCode: code,
  partnerCode: code,
  brandCode: z.string().trim().max(64).optional().nullable().transform((x) => x || undefined),
  priceIncludesVat: z.boolean().default(true),
  invoice: z.object({ no: z.string().trim().min(1).max(32), serial: z.string().trim().max(32).optional(), date: day, total: z.number().finite().optional() }).optional(),
  orderDiscount: z.object({ pct: z.number().min(0).max(100).optional(), amount: z.number().min(0).optional() }).optional(),
  term: termSchema.optional(),
  receivedDate: day.optional(),
  invoiceFix: z.object({ from: day, to: day }).optional(),
  /** Nhập ngoài đơn: chỉ nhận lý do từ người lập; người duyệt / rà soát do máy chủ ghi. */
  outsideOrder: z.object({ reason: z.string().trim().max(500) }).optional(),
  /** Mã chính sách bỏ tích trên phiếu này (không áp). */
  skipPolicies: z.array(z.string().trim().min(1).max(64)).max(200).optional(),
  paymentDiscount: z.object({ pct: z.number().min(0).max(100) }).optional(),
  lines: z.array(lineSchema).max(2000).default([]),
  schedule: z.array(z.object({ seq: z.number().int(), dueDate: day, amount: z.number().finite().positive() })).max(60).optional(),
  amount: z.number().finite().min(0).optional(),
  method: z.enum(['bank', 'cash']).optional(),
  moneyAccount: z.string().trim().max(20).regex(/^11[12]/, 'Tài khoản tiền phải là 111* (tiền mặt) hoặc 112* (ngân hàng)').optional().or(z.literal('')),
  paymentDiscountAmount: z.number().finite().min(0).optional(),
  taxCode: z.string().trim().max(16).optional(),
  costType: z.enum(['freight', 'handling', 'storage', 'insurance', 'inspection', 'other']).optional(),
  basis: z.enum(['value', 'qty']).optional(),
  refIds: z.array(z.string().regex(/^[1-9][0-9]*$/)).max(50).optional(),
  settle: z.enum(['offset', 'pay', 'refund']).optional(),
  reason: z.string().trim().max(500).optional(),
  gift: z.object({ source: z.enum(['supplier_program', 'supplier_extra', 'self_buy']), program: z.string().trim().max(64).optional(), hasVat: z.boolean() }).optional(),
  rebate: z.object({ policyCode: z.string(), period: z.string(), base: z.number(), rate: z.number(), detail: z.array(z.string()) }).optional(),
  allocation: z.array(z.object({ sku: z.string().min(1), name: z.string().optional(), amount: z.number().finite() })).max(2000).optional(),
  note: z.string().trim().max(1000).optional(),
  budget: z.number().finite().min(0).optional(),
  deliveryDate: day.optional(),
  deliveryWarehouse: z.string().trim().max(64).optional(),
  warehouseCode: z.string().trim().max(64).optional(),
});

export type DocInput = z.infer<typeof docInputSchema>;

/** Phần lưu ở cột data (jsonb). */
const DATA_KEYS = ['priceIncludesVat', 'orderDiscount', 'term', 'paymentDiscount', 'lines', 'schedule', 'amount', 'method', 'moneyAccount', 'paymentDiscountAmount', 'taxCode', 'costType', 'basis', 'settle', 'reason', 'gift', 'rebate', 'allocation', 'override', 'note', 'checks', 'policyTrace', 'invoiceTotal', 'receivedDate', 'invoiceFix', 'budget', 'deliveryDate', 'deliveryWarehouse', 'warehouseCode', 'outsideOrder', 'skipPolicies'] as const;

type Row = Awaited<ReturnType<typeof selectDocs>>[number];

function selectDocs(trx: Db, tenantId: string) {
  return trx.selectFrom('purchase_documents').selectAll().where('tenant_id', '=', tenantId).execute();
}

/** Phiếu "công nợ cố định": không tính hạn từng phiếu — không bao giờ quá hạn (sổ công nợ vẫn ghi hạn = ngày phiếu). */
export const noDueDate = (d: Pick<PDoc, 'term'>) => d.term?.basis === 'fixed';

export interface StoredDoc extends PDoc {
  revision: number;
  links: { docKey: string; docNo: string; eventId: string; role: string }[];
  checks?: { level: string; code: string; text: string }[];
  policyTrace?: unknown[];
  totals: { beforeTax: number; tax: number; total: number };
  dueDate?: string;
  isDemo: boolean;
  createdByName: string;
  approvedBy: string | null;
  approvedAt: string | null;
  updatedAt: string;
  /** Người tạo (mã tài khoản, vd user:12), thời điểm tạo; người duyệt (mã tài khoản, ghi lúc duyệt). */
  createdBy?: string; createdAt?: string; approvedActor?: string;
  /** Nhãn hiển thị "đăng nhập (Họ tên)" — danh sách chứng từ điền (userLabels). */
  createdByLabel?: string; approvedByLabel?: string;
  /** Công nợ NCC (TK 331) phát sinh từ phiếu đã ghi sổ — danh sách chứng từ điền (withDebtStatus):
   *  owed / owedPaid  = phải trả NCC (bên Có) và số đã trả / đã đối trừ; advance / advanceUsed = NCC nợ lại mình (ứng trước, trả hàng, thưởng…) và số đã đối trừ. */
  debt?: { owed: number; owedPaid: number; advance: number; advanceUsed: number };
}

/** Gắn tình trạng công nợ cho từng phiếu đã ghi sổ: cộng debt_items TK 331 của các chứng từ kế toán phiếu sinh ra (một lượt truy vấn). */
export async function withDebtStatus(trx: Db, tenantId: string, docs: StoredDoc[]): Promise<StoredDoc[]> {
  const ev = [...new Set(docs.flatMap((d) => d.links.map((l) => l.eventId)).filter(Boolean))];
  if (!ev.length) return docs;
  const rows = await trx.selectFrom('debt_items').select(['event_id', 'side', sql<string>`SUM(amount)`.as('amount'), sql<string>`SUM(settled_amount)`.as('settled')])
    .where('tenant_id', '=', tenantId).where('account_code', 'like', '331%').where('event_id', 'in', ev).groupBy(['event_id', 'side']).execute();
  const by = new Map<string, { owed: number; owedPaid: number; advance: number; advanceUsed: number }>();
  for (const r of rows) {
    const x = by.get(r.event_id) ?? by.set(r.event_id, { owed: 0, owedPaid: 0, advance: 0, advanceUsed: 0 }).get(r.event_id)!;
    if (r.side === 'credit') { x.owed += toNumber(r.amount); x.owedPaid += toNumber(r.settled); } else { x.advance += toNumber(r.amount); x.advanceUsed += toNumber(r.settled); }
  }
  return docs.map((d) => {
    if (!d.links.length) return d;
    const t = { owed: 0, owedPaid: 0, advance: 0, advanceUsed: 0 };
    for (const l of d.links) { const x = by.get(l.eventId); if (x) { t.owed += x.owed; t.owedPaid += x.owedPaid; t.advance += x.advance; t.advanceUsed += x.advanceUsed; } }
    return { ...d, debt: t };
  });
}

/** Đổi mã tài khoản (user:<id> / apikey:<id>) thành "email đăng nhập (Họ tên)" / "khoá API <tên>" — một lượt truy vấn. */
export async function userLabels(trx: Db, tenantId: string, actors: string[]): Promise<Map<string, string>> {
  const ids = (p: string) => [...new Set(actors.filter((a) => a?.startsWith(p)).map((a) => a.slice(p.length)).filter((x) => /^[0-9]+$/.test(x)))];
  const out = new Map<string, string>();
  const u = ids('user:'), k = ids('apikey:');
  if (u.length) for (const r of await trx.selectFrom('users').select(['id', 'email', 'full_name']).where('tenant_id', '=', tenantId).where('id', 'in', u).execute()) out.set(`user:${r.id}`, r.full_name && r.full_name !== r.email ? `${r.email} (${r.full_name})` : r.email);
  if (k.length) for (const r of await trx.selectFrom('api_keys').select(['id', 'name']).where('tenant_id', '=', tenantId).where('id', 'in', k).execute()) out.set(`apikey:${r.id}`, `khoá API ${r.name}`);
  return out;
}

/** Gắn nhãn người tạo / người duyệt cho danh sách chứng từ (phiếu cũ chưa có mã người duyệt thì dùng tên đã lưu). */
export async function withUserLabels(trx: Db, tenantId: string, docs: StoredDoc[]): Promise<StoredDoc[]> {
  const m = await userLabels(trx, tenantId, docs.flatMap((d) => [d.createdBy ?? '', d.approvedActor ?? '']));
  return docs.map((d) => ({ ...d, createdByLabel: m.get(d.createdBy ?? '') ?? d.createdByName, approvedByLabel: d.status === 'approved' ? (m.get(d.approvedActor ?? '') ?? d.approvedBy ?? undefined) : undefined }));
}

export function toDoc(r: Row): StoredDoc {
  const d = (r.data ?? {}) as Record<string, any>;
  const doc: StoredDoc = {
    id: String(r.id), kind: r.kind as PDoc['kind'], status: r.status as PDoc['status'], docNo: r.doc_no, docDate: String(r.doc_date).slice(0, 10),
    branchCode: r.branch_code, partnerCode: r.partner_code, brandCode: r.brand_code ?? undefined,
    priceIncludesVat: d.priceIncludesVat ?? true,
    invoice: r.invoice_no ? { no: r.invoice_no, serial: r.invoice_serial || undefined, date: String(r.invoice_date ?? r.doc_date).slice(0, 10), total: d.invoiceTotal } : undefined,
    orderDiscount: d.orderDiscount, term: d.term, paymentDiscount: d.paymentDiscount, lines: d.lines ?? [], schedule: d.schedule, amount: d.amount, method: d.method, moneyAccount: d.moneyAccount || undefined, paymentDiscountAmount: d.paymentDiscountAmount,
    taxCode: d.taxCode, costType: d.costType, basis: d.basis, refIds: (r.ref_ids ?? []).map(String), settle: d.settle, reason: d.reason, gift: d.gift, rebate: d.rebate, allocation: d.allocation,
    override: d.override, note: d.note, checks: d.checks, policyTrace: d.policyTrace, receivedDate: d.receivedDate, invoiceFix: d.invoiceFix, budget: d.budget, deliveryDate: d.deliveryDate, deliveryWarehouse: d.deliveryWarehouse, warehouseCode: d.warehouseCode, outsideOrder: d.outsideOrder, skipPolicies: d.skipPolicies,
    revision: r.revision, links: (r.links ?? []) as StoredDoc['links'],
    totals: { beforeTax: toNumber(r.total_before_tax), tax: toNumber(r.total_tax), total: toNumber(r.total) },
    dueDate: r.due_date ? String(r.due_date).slice(0, 10) : undefined,
    isDemo: r.is_demo, createdByName: r.created_by_name, approvedBy: r.approved_by, approvedAt: r.approved_at ? new Date(r.approved_at).toISOString() : null,
    updatedAt: new Date(r.updated_at).toISOString(),
    createdBy: r.created_by, createdAt: new Date(r.created_at as unknown as string).toISOString(), approvedActor: d.approvedActor,
  };
  return r.status === 'approved' ? withFrozen(doc, d.frozen as Frozen | undefined) : doc;
}

/**
 * Chỉ các chứng từ LIÊN QUAN tới một phiếu (phân tích / lưu / duyệt không đọc toàn bộ): cùng NCC (đơn đang mở, phiếu nhập theo
 * đơn, ứng trước, trùng hoá đơn, trả / đổi), cùng nhãn (hạn mức nhãn), phiếu được gắn và phiếu gắn vào phiếu này (chi phí /
 * thưởng của NCC khác trỏ tới phiếu nhập), quà cùng chi nhánh (xuất quà). Lịch sử giá tra riêng bằng SQL (priceHistory).
 */
export async function listDocsFor(trx: Db, tenantId: string, doc: { id?: string; partnerCode: string; brandCode?: string; branchCode: string; kind: string; refIds?: string[]; lines?: { brandCode?: string }[] }): Promise<StoredDoc[]> {
  const brands = [...new Set([doc.brandCode, ...(doc.lines ?? []).map((l) => l.brandCode)].filter(Boolean))] as string[];
  const refs = (doc.refIds ?? []).filter((x) => /^[1-9][0-9]*$/.test(x));
  const own = doc.id && /^[1-9][0-9]*$/.test(doc.id) ? doc.id : undefined;
  const rows = await trx.selectFrom('purchase_documents').selectAll().where('tenant_id', '=', tenantId).where((eb) => eb.or([
    eb('partner_code', '=', doc.partnerCode),
    // Cùng nhãn (hạn mức toàn nhãn): phiếu có nhãn chính đó hoặc có dòng thuộc nhãn đó (chỉ mục GIN trên data->'lines').
    ...brands.flatMap((b) => [eb('brand_code', '=', b), sql<boolean>`data -> 'lines' @> ${JSON.stringify([{ brandCode: b }])}::jsonb`]),
    ...(refs.length ? [eb('id', 'in', refs), sql<boolean>`ref_ids && ${sql.val(refs)}::bigint[]`] : []),
    ...(own ? [eb('id', '=', own), sql<boolean>`${own}::bigint = ANY(ref_ids)`] : []),
    ...(doc.kind === 'gift_out' ? [eb.and([eb('branch_code', '=', doc.branchCode), eb('kind', 'in', ['gift_in', 'gift_out', 'receipt'])])] : []),
  ])).orderBy('doc_date', 'desc').orderBy('id', 'desc').execute();
  return rows.map(toDoc);
}

/** Phiếu nhập đã duyệt có dòng chứa mã hàng (chỉ mục GIN trên data->'lines'), mới nhất trước. */
export async function receiptsWithSku(trx: Db, tenantId: string, sku: string, before: string, limit = 20): Promise<StoredDoc[]> {
  const rows = await trx.selectFrom('purchase_documents').selectAll().where('tenant_id', '=', tenantId).where('kind', '=', 'receipt').where('status', '=', 'approved')
    .where('doc_date', '<=', before).where(sql<boolean>`data -> 'lines' @> ${JSON.stringify([{ sku }])}::jsonb`).orderBy('doc_date', 'desc').limit(limit).execute();
  return rows.map(toDoc);
}

/** Phiếu đã duyệt đang dựa trên phiếu id (bỏ duyệt phải bỏ các phiếu này trước). */
export async function dependentsOf(trx: Db, tenantId: string, id: string): Promise<StoredDoc[]> {
  const rows = await trx.selectFrom('purchase_documents').selectAll().where('tenant_id', '=', tenantId).where('status', '=', 'approved').where('id', '<>', id)
    .where(sql<boolean>`${id}::bigint = ANY(ref_ids)`).execute();
  return rows.map(toDoc);
}

/** Danh sách chứng từ; bộ lọc chạy trong SQL (chỉ mục theo NCC / trạng thái / ngày). */
export async function listDocs(trx: Db, tenantId: string, f: { kind?: string; status?: string; partnerCode?: string; from?: string; to?: string } = {}): Promise<StoredDoc[]> {
  let q = trx.selectFrom('purchase_documents').selectAll().where('tenant_id', '=', tenantId);
  if (f.kind) q = q.where('kind', 'in', f.kind.split(','));
  if (f.status) q = q.where('status', '=', f.status);
  if (f.partnerCode) q = q.where('partner_code', '=', f.partnerCode);
  if (f.from) q = q.where('doc_date', '>=', f.from);
  if (f.to) q = q.where('doc_date', '<=', f.to);
  const rows = await q.orderBy('doc_date', 'desc').orderBy('id', 'desc').execute();
  return rows.map(toDoc);
}

export async function getDoc(trx: Db, tenantId: string, id: string, lock = false): Promise<StoredDoc> {
  let q = trx.selectFrom('purchase_documents').selectAll().where('tenant_id', '=', tenantId).where('id', '=', id);
  if (lock) q = q.forUpdate();
  const r = await q.executeTakeFirst();
  if (!r) throw Errors.notFound('chứng từ mua hàng');
  return toDoc(r);
}

const PREFIX: Record<string, string> = { order: 'DH', receipt: 'NM', return: 'TN', exchange: 'DO', gift_in: 'QT', gift_out: 'XQ', cost: 'CP', rebate: 'TT', prepayment: 'UT', payment: 'UC' };

/** Số phiếu tự cấp: <tiền tố><yy><mm><4 số>, bộ đếm theo loại + năm (document_sequences). */
export async function nextDocNo(trx: Db, tenantId: string, kind: string, docDate: string): Promise<string> {
  const year = Number(docDate.slice(0, 4));
  const row = await trx.insertInto('document_sequences').values({ tenant_id: tenantId, doc_type: `mh:${kind}`, year, last_no: 1 })
    .onConflict((oc) => oc.columns(['tenant_id', 'doc_type', 'year']).doUpdateSet({ last_no: sql`document_sequences.last_no + 1` }))
    .returning('last_no').executeTakeFirstOrThrow();
  return `${PREFIX[kind] ?? 'MH'}${docDate.slice(2, 4)}${docDate.slice(5, 7)}${String(row.last_no).padStart(4, '0')}`;
}

/** Ghi các cột + data từ chứng từ đã tính. */
export function rowValues(doc: PDoc & { invoiceTotal?: number }, calc: { beforeTax: number; tax: number; payable: number; dueDate?: string }, extra: Record<string, unknown> = {}) {
  const data: Record<string, unknown> = {};
  const src = { ...doc, invoiceTotal: doc.invoice?.total, ...extra } as Record<string, unknown>;
  for (const k of DATA_KEYS) if (src[k] !== undefined) data[k] = src[k];
  const gift = doc.kind === 'gift_in' || doc.kind === 'gift_out';
  const giftValue = gift ? doc.lines.reduce((s, l) => s + Math.round(l.qty * (l.price || 0)), 0) : 0;
  const amountOnly = !doc.lines.length && (doc.kind === 'cost' || doc.kind === 'rebate');
  const tax = amountOnly ? amountTax(doc) : 0;
  const money = gift ? giftValue : doc.lines.length ? calc.payable : (doc.amount ?? 0) + tax;
  return {
    kind: doc.kind, doc_no: doc.docNo, doc_date: doc.docDate, branch_code: doc.branchCode, partner_code: doc.partnerCode, brand_code: doc.brandCode ?? null,
    invoice_no: doc.invoice?.no ?? null, invoice_serial: doc.invoice?.serial ?? '', invoice_date: doc.invoice?.date ?? null, due_date: calc.dueDate ?? null,
    total_before_tax: gift ? giftValue : doc.lines.length ? calc.beforeTax : doc.amount ?? 0, total_tax: doc.lines.length && !gift ? calc.tax : tax, total: money,
    ref_ids: doc.refIds ?? [], data: JSON.stringify(data),
  };
}
