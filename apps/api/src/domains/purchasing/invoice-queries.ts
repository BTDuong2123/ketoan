/** Hoá đơn nhà cung cấp: đọc, dò mã hàng, đối chiếu phiếu nhập. */
import { sql } from 'kysely';
import { TAX_RATE, computeDoc, invoiceLabel, matchLine, reconcileInvoice, sameInvoice, unitFor, type Check, type InvoiceLine, type MatchSources, type PDoc, type Policy, type ProductUnit, type ReconcileResult, type ReceiptLineLite, type SupplierInvoice } from '@ketoan/contracts/purchasing';
import { toNumber, type Db } from '../../db/client.js';
import { Errors } from '../../core/errors.js';
import { unitsOf } from './purchase-prices.js';
import type { StoredDoc } from './store.js';
import { iso, json, ts, r2 } from './invoice-common.js';

/* ------------------------------------------------------------------ nguồn nhận diện */

/** Bảng nhận diện đã học + khai mặt hàng của NCC + danh mục mặt hàng (mã, tên, ĐVT). */
export async function matchSources(trx: Db, tenantId: string, partnerCode: string): Promise<MatchSources> {
  const [aliases, declared, products] = await Promise.all([
    trx.selectFrom('supplier_item_aliases').select(['supplier_sku', 'supplier_name', 'supplier_unit', 'sku', 'unit']).where('tenant_id', '=', tenantId).where('partner_code', '=', partnerCode).orderBy('hits', 'desc').execute(),
    trx.selectFrom('supplier_products').select(['sku', 'unit', 'supplier_sku', 'supplier_name']).where('tenant_id', '=', tenantId).where('partner_code', '=', partnerCode).where('is_active', '=', true).execute(),
    trx.selectFrom('products').select(['sku', 'name', 'unit']).where('tenant_id', '=', tenantId).where('is_active', '=', true).execute(),
  ]);
  return {
    aliases: aliases.map((a) => ({ supplierSku: a.supplier_sku, supplierName: a.supplier_name, supplierUnit: a.supplier_unit, sku: a.sku, unit: a.unit })),
    declared: declared.map((d) => ({ sku: d.sku, unit: d.unit, supplierSku: d.supplier_sku, supplierName: d.supplier_name })),
    products: products.map((p) => ({ sku: p.sku, name: p.name, unit: p.unit ?? undefined })),
    units: {},
  };
}

/** Nhận diện các dòng (giữ dòng người dùng đã chọn mã); ĐVT bên mình theo ĐVT đã khai của mã. */
export async function matchLines(trx: Db, tenantId: string, src: MatchSources, lines: InvoiceLine[]): Promise<InvoiceLine[]> {
  const first = lines.map((l) => (l.sku && (l.matchSource === 'manual' || l.matchSource === 'alias' || l.matchSource === 'declared' || l.matchSource === 'own_sku') ? l : { ...l, ...matchLine(l, src) }));
  const skus = [...new Set(first.flatMap((l) => [l.sku, ...(l.candidates ?? []).map((c) => c.sku)]).filter(Boolean) as string[])];
  const units = await unitsOf(trx, tenantId, skus);
  return first.map((l) => ({
    ...l,
    unit: l.sku ? (l.unit && (units[l.sku] ?? []).some((u) => u.unit === l.unit) ? l.unit : unitFor(units[l.sku], l.supplierUnit, l.unit ?? undefined) || null) : null,
    candidates: (l.candidates ?? []).map((c) => ({ ...c, unit: unitFor(units[c.sku], l.supplierUnit) })),
  }));
}

/* ------------------------------------------------------------------ đọc */

type InvRow = { id: string; partner_code: string; invoice_form: string; invoice_series: string; invoice_no: string; invoice_date: unknown; seller_tax_code: string; seller_name: string; buyer_tax_code: string; total_before_tax: string; total_discount: string; total_tax: string; total: string; source: string; status: string; data: unknown; note: string; created_by: string; updated_by: string; created_at: unknown; updated_at: unknown; cancelled_by: string | null; cancelled_at: unknown; cancel_reason: string | null };

type LineRow = { id: string; invoice_id: string; line_no: number; supplier_sku: string; supplier_name: string; supplier_unit: string; qty: string; price: string; discount_amount: string; amount: string; tax_rate: string | null; tax_amount: string; is_gift: boolean; sku: string | null; unit: string | null; match_source: string };

const toLine = (r: LineRow): InvoiceLine => ({
  id: String(r.id), lineNo: r.line_no, supplierSku: r.supplier_sku, supplierName: r.supplier_name, supplierUnit: r.supplier_unit, qty: toNumber(r.qty), price: toNumber(r.price), discountAmount: toNumber(r.discount_amount),
  amount: toNumber(r.amount), taxRate: r.tax_rate === null ? null : toNumber(r.tax_rate), taxAmount: toNumber(r.tax_amount), isGift: r.is_gift, sku: r.sku, unit: r.unit, matchSource: r.match_source as InvoiceLine['matchSource'],
});

const toInvoice = (r: InvRow, lines: InvoiceLine[]): SupplierInvoice => ({
  id: String(r.id), partnerCode: r.partner_code, form: r.invoice_form, series: r.invoice_series, no: r.invoice_no, date: iso(r.invoice_date), sellerTaxCode: r.seller_tax_code, sellerName: r.seller_name,
  buyerTaxCode: r.buyer_tax_code, totalBeforeTax: toNumber(r.total_before_tax), totalDiscount: toNumber(r.total_discount), totalTax: toNumber(r.total_tax), total: toNumber(r.total),
  source: r.source as SupplierInvoice['source'], status: r.status as SupplierInvoice['status'], data: json(r.data) ?? {}, note: r.note, lines,
  createdBy: r.created_by, updatedBy: r.updated_by, createdAt: ts(r.created_at), updatedAt: ts(r.updated_at), cancelledBy: r.cancelled_by, cancelledAt: ts(r.cancelled_at) ?? null, cancelReason: r.cancel_reason,
});

export async function loadInvoices(trx: Db, tenantId: string, f: { id?: string; ids?: string[]; partnerCode?: string; from?: string; to?: string; status?: string; withLines?: boolean } = {}): Promise<SupplierInvoice[]> {
  let q = trx.selectFrom('supplier_invoices').selectAll().where('tenant_id', '=', tenantId);
  if (f.id) q = q.where('id', '=', f.id);
  if (f.ids) q = q.where('id', 'in', f.ids.length ? f.ids : ['0']);
  if (f.partnerCode) q = q.where('partner_code', '=', f.partnerCode);
  if (f.from) q = q.where('invoice_date', '>=', f.from);
  if (f.to) q = q.where('invoice_date', '<=', f.to);
  if (f.status) q = q.where('status', '=', f.status);
  const rows = (await q.orderBy('invoice_date', 'desc').orderBy('id', 'desc').execute()) as unknown as InvRow[];
  if (!rows.length) return [];
  const lines = (await trx.selectFrom('supplier_invoice_lines').selectAll().where('tenant_id', '=', tenantId).where('invoice_id', 'in', rows.map((r) => r.id)).orderBy('invoice_id').orderBy('line_no').execute()) as unknown as LineRow[];
  const byInv = new Map<string, InvoiceLine[]>();
  for (const l of lines) (byInv.get(String(l.invoice_id)) ?? byInv.set(String(l.invoice_id), []).get(String(l.invoice_id))!).push(toLine(l));
  return rows.map((r) => toInvoice(r, byInv.get(String(r.id)) ?? []));
}

/** Hoá đơn còn hiệu lực trùng NCC × ký hiệu × số (bỏ số 0 đầu). */
export async function findDuplicate(trx: Db, tenantId: string, partnerCode: string, series: string, no: string, exceptId?: string) {
  let q = trx.selectFrom('supplier_invoices').select(['id', 'invoice_series', 'invoice_no']).where('tenant_id', '=', tenantId).where('partner_code', '=', partnerCode).where('status', '=', 'active')
    .where(sql<boolean>`ltrim(invoice_no, '0') = ltrim(${no}, '0')`).where(sql<boolean>`lower(invoice_series) = lower(${series})`);
  if (exceptId) q = q.where('id', '!=', exceptId);
  return q.executeTakeFirst();
}

/* ------------------------------------------------------------------ phiếu nhập cùng hoá đơn + đối soát */

/** Thuế suất của dòng phiếu: V13K / KCT / KKKN = không chịu thuế (null). */
const rateOfCode = (code: string): number | null => (['V13K', 'KCT', 'KKKN', 'R00K'].includes(code) ? null : TAX_RATE[code] ?? null);

/** Phiếu nhập (chưa huỷ) cùng NCC + số / ký hiệu hoá đơn. */
export const receiptsOfInvoice = (inv: Pick<SupplierInvoice, 'partnerCode' | 'no' | 'series'>, docs: StoredDoc[]) =>
  docs.filter((d) => d.kind === 'receipt' && d.status !== 'cancelled' && d.partnerCode === inv.partnerCode && d.invoice?.no && sameInvoice({ no: d.invoice.no, series: d.invoice.serial }, inv));

/** Dòng + tổng tiền phiếu nhập để đối soát (phiếu đã duyệt: số đã chốt; nháp: tính theo chính sách hiện hành). */
export function receiptSide(docs: (PDoc & { totals?: StoredDoc['totals'] })[], policies: Policy[], units: Record<string, ProductUnit[]>): { lines: ReceiptLineLite[]; total: { beforeTax: number; tax: number; total: number } } {
  const lines: ReceiptLineLite[] = [];
  const total = { beforeTax: 0, tax: 0, total: 0 };
  for (const d of docs) {
    const c = computeDoc(d, d.status === 'approved' ? [] : policies, { units });
    for (const l of c.lines) if (l.sku) lines.push({ sku: l.sku, unit: l.unit, qty: l.qty, beforeTax: l.beforeTax, taxRate: rateOfCode(l.taxCode), gift: l.lineType !== 'buy', name: l.name });
    total.beforeTax += c.beforeTax; total.tax += c.tax; total.total += c.payable;
  }
  return { lines, total: { beforeTax: r2(total.beforeTax), tax: r2(total.tax), total: r2(total.total) } };
}

export async function reconcileWith(trx: Db, tenantId: string, inv: SupplierInvoice, receipts: (PDoc & { totals?: StoredDoc['totals'] })[], policies: Policy[]): Promise<ReconcileResult> {
  const skus = [...new Set([...inv.lines.map((l) => l.sku), ...receipts.flatMap((d) => d.lines.map((l) => l.sku))].filter(Boolean) as string[])];
  const units = await unitsOf(trx, tenantId, skus);
  const names = Object.fromEntries((skus.length ? await trx.selectFrom('products').select(['sku', 'name']).where('tenant_id', '=', tenantId).where('sku', 'in', skus).execute() : []).map((p) => [p.sku, p.name]));
  const side = receiptSide(receipts, policies, units);
  return reconcileInvoice(inv, side.lines, units, side.total, { names });
}

export type InvoiceState = 'unmatched' | 'no_receipt' | 'mismatched' | 'matched' | 'cancelled';

export interface InvoiceListRow extends Omit<SupplierInvoice, 'lines'> {
  lineCount: number; unmatched: number; receipts: { id: string; docNo: string; status: string; docDate: string }[]; state: InvoiceState; issues: string[]; attachments: number;
}

/** Danh sách hoá đơn + tình trạng: chưa nhận diện mã / chưa có phiếu nhập / lệch phiếu / khớp. */
export async function listInvoices(trx: Db, tenantId: string, docs: StoredDoc[], policies: Policy[], f: { partnerCode?: string; from?: string; to?: string; status?: string } = {}): Promise<InvoiceListRow[]> {
  const list = await loadInvoices(trx, tenantId, f);
  const atts = list.length ? await trx.selectFrom('purchase_attachments').select(['owner_id', sql<string>`COUNT(*)`.as('n')]).where('tenant_id', '=', tenantId).where('owner_type', '=', 'invoice').where('owner_id', 'in', list.map((x) => x.id!)).groupBy('owner_id').execute() : [];
  const attOf = new Map(atts.map((a) => [a.owner_id, toNumber(a.n)]));
  const out: InvoiceListRow[] = [];
  for (const inv of list) {
    const recs = receiptsOfInvoice(inv, docs);
    const unmatched = inv.lines.filter((l) => !l.sku).length;
    let state: InvoiceState, issues: string[] = [];
    if (inv.status === 'cancelled') state = 'cancelled';
    else if (unmatched) state = 'unmatched';
    else if (!recs.length) state = 'no_receipt';
    else { const rc = await reconcileWith(trx, tenantId, inv, recs, policies); issues = rc.issues; state = rc.ok ? 'matched' : 'mismatched'; }
    const { lines, ...head } = inv;
    out.push({ ...head, lineCount: lines.length, unmatched, receipts: recs.map((d) => ({ id: d.id, docNo: d.docNo, status: d.status, docDate: d.docDate })), state, issues, attachments: attOf.get(inv.id!) ?? 0 });
  }
  return out;
}

/** Một hoá đơn: dòng (dòng chưa nhận diện kèm gợi ý), phiếu nhập cùng số hoá đơn, kết quả đối soát. */
export async function getInvoice(trx: Db, tenantId: string, id: string, docs: StoredDoc[], policies: Policy[]) {
  const inv = (await loadInvoices(trx, tenantId, { id }))[0];
  if (!inv) throw Errors.notFound('hoá đơn NCC');
  const src = await matchSources(trx, tenantId, inv.partnerCode);
  inv.lines = await matchLines(trx, tenantId, src, inv.lines.map((l) => (l.sku ? { ...l, matchSource: l.matchSource === 'none' ? 'manual' : l.matchSource } : l)));
  const recs = receiptsOfInvoice(inv, docs);
  const reconcile = recs.length ? await reconcileWith(trx, tenantId, inv, recs, policies) : null;
  return { invoice: inv, receipts: recs.map((d) => ({ id: d.id, docNo: d.docNo, status: d.status, docDate: d.docDate, total: d.totals?.total ?? 0 })), reconcile };
}

/* ------------------------------------------------------------------ dùng ở phiếu nhập */

/** Phiếu nhập có số hoá đơn đã lưu ở Hoá đơn NCC → đối soát ngay (cảnh báo, không chặn). */
export async function invoiceCheck(trx: Db, tenantId: string, doc: PDoc, docs: StoredDoc[], policies: Policy[]): Promise<Check[]> {
  if (doc.kind !== 'receipt' || !doc.invoice?.no || !doc.partnerCode) return [];
  const cands = await trx.selectFrom('supplier_invoices').select(['id', 'invoice_series', 'invoice_no']).where('tenant_id', '=', tenantId).where('partner_code', '=', doc.partnerCode).where('status', '=', 'active')
    .where(sql<boolean>`ltrim(invoice_no, '0') = ltrim(${doc.invoice.no}, '0')`).execute();
  const hit = cands.find((c) => sameInvoice({ no: c.invoice_no, series: c.invoice_series }, { no: doc.invoice!.no, series: doc.invoice!.serial }));
  if (!hit) {
    // Chỉ nhắc với NCC đã dùng Hoá đơn NCC (đã có ít nhất một hoá đơn lưu) — NCC chưa dùng thì không làm rối khung kiểm tra.
    const used = await trx.selectFrom('supplier_invoices').select('id').where('tenant_id', '=', tenantId).where('partner_code', '=', doc.partnerCode).limit(1).executeTakeFirst();
    return used ? [{ level: 'info', code: 'inv_not_stored', text: `Hoá đơn ${doc.invoice.no} chưa có ở Hoá đơn NCC (MH22) — nhập Excel / quét hoá đơn để đối soát từng dòng` }] : [];
  }
  const inv = (await loadInvoices(trx, tenantId, { id: String(hit.id) }))[0]!;
  // Các phiếu nhập khác cùng hoá đơn (giao nhiều lần) cộng chung với phiếu đang lập.
  const others = receiptsOfInvoice(inv, docs).filter((d) => d.id !== doc.id);
  const rc = await reconcileWith(trx, tenantId, inv, [...others, doc], policies);
  const label = invoiceLabel(inv);
  if (rc.ok) return [{ level: 'info', code: 'inv_match', text: `Đối soát hoá đơn NCC ${label}: khớp từng dòng (SL, giá chưa thuế, thuế suất, tổng tiền)` }];
  return [{ level: 'warn', code: 'inv_diff', text: `Lệch hoá đơn NCC ${label}: ${rc.issues.slice(0, 4).join('; ')}${rc.issues.length > 4 ? ` … (+${rc.issues.length - 4})` : ''}` }];
}
