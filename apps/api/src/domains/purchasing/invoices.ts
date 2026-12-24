/**
 * HOÁ ĐƠN ĐẦU VÀO CỦA NCC — lưu riêng từng hoá đơn (đầu + dòng theo cách NCC ghi), nhận diện mã bên mình, học cách ghi của NCC,
 * đối soát với phiếu nhập (gắn qua NCC + số / ký hiệu hoá đơn).
 *   prepareInvoices  hoá đơn đọc được (Excel / AI / API) → chuẩn hoá + nhận diện mã + báo trùng — chưa lưu (xem trước)
 *   saveInvoice      thêm / sửa; dòng người dùng chọn mã (matchSource 'manual') → học vào supplier_item_aliases
 *   getInvoice       hoá đơn + gợi ý mã cho dòng chưa nhận diện + phiếu nhập cùng số hoá đơn + kết quả đối soát
 *   invoiceCheck     dùng ở bộ máy phiếu nhập: phiếu có số hoá đơn đã lưu → đối soát, cảnh báo chỗ lệch
 *   scanInvoice      gửi tệp ảnh / PDF sang dịch vụ đọc hoá đơn bên ngoài (INVOICE_AI_URL) → khuôn ParsedInvoice → prepare
 * Nhật ký: JSONL mua hàng (invoice_created / invoice_updated / invoice_cancelled / invoice_imported / invoice_scanned / alias_learned / alias_deleted).
 */
import { sql } from 'kysely';
import { invoiceLabel, nameKey, normalizeParsed, type InvoiceLine, type ItemAlias, type ParsedInvoice, type SupplierInvoice } from '@ketoan/contracts/purchasing';
import { type Db } from '../../db/client.js';
import { Errors } from '../../core/errors.js';
import { logEvents } from './log.js';
import { unitsOf } from './purchase-prices.js';
import { matchSources, matchLines, findDuplicate, loadInvoices } from './invoice-queries.js';
import { r2, ts } from './invoice-common.js';
import { type InvoiceInput, parsedInvoiceSchema } from './invoice-schemas.js';

export { invoiceLineSchema, invoiceInputSchema, parsedInvoiceSchema, type InvoiceInput } from './invoice-schemas.js';
export { matchSources, matchLines, receiptsOfInvoice, receiptSide, reconcileWith, listInvoices, getInvoice, invoiceCheck, type InvoiceState, type InvoiceListRow } from './invoice-queries.js';

/* ------------------------------------------------------------------ ghi */

/** Chuẩn hoá + nhận diện mã + báo trùng (chưa lưu) — xem trước khi nhập Excel / quét AI. */
export async function prepareInvoices(trx: Db, tenantId: string, partnerCode: string, parsed: ParsedInvoice[]) {
  const src = await matchSources(trx, tenantId, partnerCode);
  const out: (Omit<SupplierInvoice, 'source' | 'status' | 'note'> & { duplicateOf?: string; warnings: string[] })[] = [];
  for (const p of parsed) {
    const n = normalizeParsed(p);
    const lines = await matchLines(trx, tenantId, src, n.lines);
    const dup = n.no && partnerCode ? await findDuplicate(trx, tenantId, partnerCode, n.series, n.no) : undefined;
    const warnings: string[] = [];
    if (!n.no) warnings.push('Thiếu số hoá đơn');
    if (!n.date) warnings.push('Thiếu ngày hoá đơn');
    const sumBefore = r2(lines.reduce((s, l) => s + l.amount, 0)), sumTax = r2(lines.reduce((s, l) => s + l.taxAmount, 0));
    if (Math.abs(sumBefore - n.totalBeforeTax) > 10) warnings.push(`Cộng dòng ${sumBefore.toLocaleString('vi-VN')} khác tổng tiền hàng ghi trên HĐ ${n.totalBeforeTax.toLocaleString('vi-VN')}`);
    if (Math.abs(sumTax - n.totalTax) > 10) warnings.push(`Cộng tiền thuế các dòng ${sumTax.toLocaleString('vi-VN')} khác tiền thuế trên HĐ ${n.totalTax.toLocaleString('vi-VN')}`);
    if (dup) warnings.push(`Đã có hoá đơn ${invoiceLabel({ series: dup.invoice_series, no: dup.invoice_no })} của NCC này — ghi sẽ bị bỏ qua`);
    out.push({ ...n, partnerCode, lines, ...(dup ? { duplicateOf: String(dup.id) } : {}), warnings });
  }
  return out;
}

/** Học cách ghi: NCC × mã / tên / ĐVT bên NCC → mã + ĐVT bên mình (đã có thì cộng số lần gặp, đổi mã nếu người dùng chọn khác). */
async function learn(trx: Db, tenantId: string, actor: string, partnerCode: string, lines: InvoiceLine[], source: 'manual' | 'auto' | 'ai'): Promise<number> {
  let n = 0;
  for (const l of lines) {
    if (!l.sku || !l.unit) continue;
    const key = nameKey(l.supplierName);
    const ex = await trx.selectFrom('supplier_item_aliases').select(['id', 'sku', 'unit']).where('tenant_id', '=', tenantId).where('partner_code', '=', partnerCode)
      .where(sql<boolean>`lower(supplier_sku) = lower(${l.supplierSku})`).where('supplier_name_key', '=', key).where(sql<boolean>`lower(supplier_unit) = lower(${l.supplierUnit})`).executeTakeFirst();
    if (ex) {
      const changed = ex.sku !== l.sku || ex.unit !== l.unit;
      await trx.updateTable('supplier_item_aliases').set({ sku: l.sku, unit: l.unit, hits: sql`hits + 1`, last_seen_at: new Date(), ...(changed ? { source, updated_by: actor, updated_at: new Date() } : {}) }).where('id', '=', ex.id).execute();
      if (changed) n++;
    } else {
      await trx.insertInto('supplier_item_aliases').values({ tenant_id: tenantId, partner_code: partnerCode, supplier_sku: l.supplierSku, supplier_name: l.supplierName, supplier_name_key: key, supplier_unit: l.supplierUnit, sku: l.sku, unit: l.unit, source, created_by: actor, updated_by: actor }).execute();
      n++;
    }
  }
  return n;
}

async function checkSkus(trx: Db, tenantId: string, lines: InvoiceInput['lines']) {
  const skus = [...new Set(lines.map((l) => l.sku).filter(Boolean) as string[])];
  if (!skus.length) return;
  const units = await unitsOf(trx, tenantId, skus);
  for (const [i, l] of lines.entries()) {
    if (!l.sku) continue;
    if (!l.unit) throw Errors.validation(`Dòng ${i + 1} (${l.supplierName || l.supplierSku}): chọn ĐVT bên mình tương ứng ĐVT "${l.supplierUnit}" NCC ghi — mã ${l.sku} chưa có ĐVT này (hoặc khai thêm ĐVT cho mặt hàng ở DM10)`);
    if (!units[l.sku]?.length) throw Errors.validation(`Dòng ${i + 1} (${l.supplierName || l.supplierSku}): mã ${l.sku} chưa có trong danh mục mặt hàng`);
    if (l.unit && !units[l.sku]!.some((u) => u.unit === l.unit)) throw Errors.validation(`Dòng ${i + 1}: ĐVT "${l.unit}" chưa khai cho mã ${l.sku} (có: ${units[l.sku]!.map((u) => u.unit).join(', ')})`);
  }
}

/** Thêm / sửa hoá đơn. Trùng NCC × ký hiệu × số với hoá đơn còn hiệu lực → báo lỗi. Dòng chọn mã tay → học. */
export async function saveInvoice(trx: Db, tenantId: string, actor: string, input: InvoiceInput, id?: string): Promise<SupplierInvoice> {
  if (id) {
    const cur = await trx.selectFrom('supplier_invoices').select(['status']).where('tenant_id', '=', tenantId).where('id', '=', id).executeTakeFirst();
    if (!cur) throw Errors.notFound('hoá đơn NCC');
    if (cur.status === 'cancelled') throw Errors.conflict('Hoá đơn đã huỷ — không sửa được');
  }
  const dup = await findDuplicate(trx, tenantId, input.partnerCode, input.series, input.no, id);
  if (dup) throw Errors.conflict(`Hoá đơn ${invoiceLabel({ series: input.series, no: input.no })} của NCC ${input.partnerCode} đã có (mở hoá đơn đó để sửa)`, { duplicateOf: String(dup.id) });
  await checkSkus(trx, tenantId, input.lines);
  const head = {
    partner_code: input.partnerCode, invoice_form: input.form, invoice_series: input.series, invoice_no: input.no, invoice_date: input.date, seller_tax_code: input.sellerTaxCode,
    seller_name: input.sellerName, buyer_tax_code: input.buyerTaxCode, total_before_tax: input.totalBeforeTax, total_discount: input.totalDiscount, total_tax: input.totalTax, total: input.total,
    note: input.note, data: JSON.stringify(input.data ?? {}), updated_by: actor, updated_at: new Date(),
  };
  let invId = id;
  if (id) await trx.updateTable('supplier_invoices').set(head).where('tenant_id', '=', tenantId).where('id', '=', id).execute();
  else invId = String((await trx.insertInto('supplier_invoices').values({ tenant_id: tenantId, ...head, source: input.source, created_by: actor }).returning('id').executeTakeFirstOrThrow()).id);
  await trx.deleteFrom('supplier_invoice_lines').where('tenant_id', '=', tenantId).where('invoice_id', '=', invId!).execute();
  const lines: InvoiceLine[] = input.lines.map((l, i) => ({ ...l, lineNo: i + 1, sku: l.sku ?? null, unit: l.sku ? l.unit ?? null : null, matchSource: l.sku ? l.matchSource === 'none' ? 'manual' : l.matchSource : 'none' }));
  await trx.insertInto('supplier_invoice_lines').values(lines.map((l) => ({
    tenant_id: tenantId, invoice_id: invId!, line_no: l.lineNo, supplier_sku: l.supplierSku, supplier_name: l.supplierName, supplier_unit: l.supplierUnit, qty: l.qty, price: l.price, discount_amount: l.discountAmount,
    amount: l.amount, tax_rate: l.taxRate, tax_amount: l.taxAmount, is_gift: l.isGift, sku: l.sku, unit: l.unit, match_source: l.matchSource, data: '{}',
  }))).execute();
  // Học: dòng người dùng chọn mã (hoặc AI chọn) — lần sau cùng cách ghi tự nhận đúng mã.
  const learned = await learn(trx, tenantId, actor, input.partnerCode, lines.filter((l) => l.matchSource === 'manual'), input.source === 'ai' ? 'ai' : 'manual');
  const label = invoiceLabel(input);
  await logEvents(tenantId, [
    { event: id ? 'invoice_updated' : 'invoice_created', docNo: label, user: actor, data: { partnerCode: input.partnerCode, invoiceId: invId, source: input.source, date: input.date, total: input.total, lines: lines.length, unmatched: lines.filter((l) => !l.sku).length } },
    ...(learned ? [{ event: 'alias_learned', docNo: label, user: actor, data: { partnerCode: input.partnerCode, count: learned, lines: lines.filter((l) => l.matchSource === 'manual').map((l) => ({ supplierSku: l.supplierSku, supplierName: l.supplierName, supplierUnit: l.supplierUnit, sku: l.sku, unit: l.unit })) } }] : []),
  ]);
  return (await loadInvoices(trx, tenantId, { id: invId }))[0]!;
}

/** Nhập nhiều hoá đơn một lần (Excel / AI / API): trùng thì bỏ qua (báo lại), dòng chưa nhận diện vẫn lưu để chọn mã sau. */
export async function importInvoices(trx: Db, tenantId: string, actor: string, list: InvoiceInput[]): Promise<{ saved: { id: string; label: string }[]; skipped: { label: string; reason: string }[] }> {
  const saved: { id: string; label: string }[] = [], skipped: { label: string; reason: string }[] = [];
  for (const x of list) {
    const label = invoiceLabel(x);
    if (await findDuplicate(trx, tenantId, x.partnerCode, x.series, x.no)) { skipped.push({ label, reason: 'đã có hoá đơn này' }); continue; }
    const inv = await saveInvoice(trx, tenantId, actor, x);
    saved.push({ id: inv.id!, label });
  }
  if (list.length) await logEvents(tenantId, [{ event: 'invoice_imported', docNo: '', user: actor, data: { partnerCode: list[0]!.partnerCode, source: list[0]!.source, saved: saved.map((s) => s.label), skipped } }]);
  return { saved, skipped };
}

export async function cancelInvoice(trx: Db, tenantId: string, actor: string, id: string, reason: string) {
  const cur = await trx.selectFrom('supplier_invoices').select(['status', 'invoice_series', 'invoice_no', 'partner_code']).where('tenant_id', '=', tenantId).where('id', '=', id).executeTakeFirst();
  if (!cur) throw Errors.notFound('hoá đơn NCC');
  if (cur.status === 'cancelled') throw Errors.conflict('Hoá đơn đã huỷ');
  await trx.updateTable('supplier_invoices').set({ status: 'cancelled', cancelled_by: actor, cancelled_at: new Date(), cancel_reason: reason, updated_by: actor, updated_at: new Date() }).where('id', '=', id).execute();
  await logEvents(tenantId, [{ event: 'invoice_cancelled', docNo: invoiceLabel({ series: cur.invoice_series, no: cur.invoice_no }), user: actor, data: { partnerCode: cur.partner_code, invoiceId: id, reason } }]);
}

/* ------------------------------------------------------------------ bảng nhận diện */

export async function listAliases(trx: Db, tenantId: string, partnerCode?: string): Promise<(ItemAlias & { productName: string })[]> {
  let q = trx.selectFrom('supplier_item_aliases as a').leftJoin('products as p', (j) => j.onRef('p.tenant_id', '=', 'a.tenant_id').onRef('p.sku', '=', 'a.sku'))
    .select(['a.id', 'a.partner_code', 'a.supplier_sku', 'a.supplier_name', 'a.supplier_unit', 'a.sku', 'a.unit', 'a.hits', 'a.source', 'a.last_seen_at', 'a.created_by', 'a.updated_by', 'a.created_at', 'a.updated_at', 'p.name'])
    .where('a.tenant_id', '=', tenantId);
  if (partnerCode) q = q.where('a.partner_code', '=', partnerCode);
  const rows = await q.orderBy('a.partner_code').orderBy('a.supplier_name').execute();
  return rows.map((r) => ({ id: String(r.id), partnerCode: r.partner_code, supplierSku: r.supplier_sku, supplierName: r.supplier_name, supplierUnit: r.supplier_unit, sku: r.sku, unit: r.unit, hits: r.hits, source: r.source as ItemAlias['source'],
    lastSeenAt: ts(r.last_seen_at), createdBy: r.created_by, updatedBy: r.updated_by, createdAt: ts(r.created_at), updatedAt: ts(r.updated_at), productName: r.name ?? '' }));
}

export async function deleteAlias(trx: Db, tenantId: string, actor: string, id: string) {
  const row = await trx.selectFrom('supplier_item_aliases').selectAll().where('tenant_id', '=', tenantId).where('id', '=', id).executeTakeFirst();
  if (!row) throw Errors.notFound('cách ghi đã học');
  await trx.deleteFrom('supplier_item_aliases').where('id', '=', id).execute();
  // Xoá vĩnh viễn: nhật ký ghi đủ nội dung để tra lại.
  await logEvents(tenantId, [{ event: 'alias_deleted', docNo: '', user: actor, data: { partnerCode: row.partner_code, supplierSku: row.supplier_sku, supplierName: row.supplier_name, supplierUnit: row.supplier_unit, sku: row.sku, unit: row.unit, hits: row.hits, source: row.source, createdBy: row.created_by } }]);
}

/* ------------------------------------------------------------------ đọc hoá đơn bằng dịch vụ ngoài (AI) */

export const scanConfigured = () => Boolean(process.env.INVOICE_AI_URL);

/**
 * Gửi tệp sang dịch vụ đọc hoá đơn (ChatGPT, Claude… do đơn vị tự dựng / chọn) — địa chỉ INVOICE_AI_URL, khoá INVOICE_AI_KEY (tuỳ chọn).
 * Gửi:  POST { fileName, mime, dataBase64, hint: { partnerCode, partnerName, partnerTaxCode, buyerTaxCode } }
 * Nhận: { invoices: ParsedInvoice[] } (hoặc một ParsedInvoice) — đúng khuôn parsedInvoiceSchema.
 */
export async function scanInvoice(trx: Db, tenantId: string, actor: string, body: { partnerCode: string; fileName: string; mime: string; dataBase64: string }) {
  const url = process.env.INVOICE_AI_URL;
  if (!url) throw Errors.validation('Chưa cấu hình dịch vụ đọc hoá đơn (biến môi trường INVOICE_AI_URL) — dùng Nhập Excel hoặc gõ tay');
  const partner = await trx.selectFrom('partners').select(['name', 'tax_code']).where('tenant_id', '=', tenantId).where('code', '=', body.partnerCode).executeTakeFirst();
  const tenant = await trx.selectFrom('tenants').select(['tax_code']).where('id', '=', tenantId).executeTakeFirst();
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), Number(process.env.INVOICE_AI_TIMEOUT_MS ?? 120_000));
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST', signal: ctl.signal,
      headers: { 'content-type': 'application/json', ...(process.env.INVOICE_AI_KEY ? { authorization: `Bearer ${process.env.INVOICE_AI_KEY}` } : {}) },
      body: JSON.stringify({ fileName: body.fileName, mime: body.mime, dataBase64: body.dataBase64, hint: { partnerCode: body.partnerCode, partnerName: partner?.name ?? '', partnerTaxCode: partner?.tax_code ?? '', buyerTaxCode: tenant?.tax_code ?? '' } }),
    });
  } catch (e) {
    throw Errors.validation(`Không gọi được dịch vụ đọc hoá đơn: ${(e as Error).name === 'AbortError' ? 'quá thời gian chờ' : (e as Error).message}`);
  } finally { clearTimeout(timer); }
  if (!res.ok) throw Errors.validation(`Dịch vụ đọc hoá đơn báo lỗi ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const raw = (await res.json()) as unknown;
  const arr = Array.isArray((raw as { invoices?: unknown }).invoices) ? (raw as { invoices: unknown[] }).invoices : Array.isArray(raw) ? raw : [raw];
  const parsed: ParsedInvoice[] = [];
  for (const x of arr) {
    const p = parsedInvoiceSchema.safeParse(x);
    if (!p.success) throw Errors.validation(`Dịch vụ đọc hoá đơn trả sai khuôn: ${p.error.issues.slice(0, 3).map((i) => `${i.path.join('.')} ${i.message}`).join('; ')}`);
    parsed.push({ ...p.data, data: { ...(p.data.data ?? {}), fileName: body.fileName } } as ParsedInvoice);
  }
  await logEvents(tenantId, [{ event: 'invoice_scanned', docNo: parsed.map((p) => invoiceLabel({ series: p.series ?? '', no: p.no })).join(', '), user: actor, data: { partnerCode: body.partnerCode, fileName: body.fileName, invoices: parsed.length, lines: parsed.reduce((s, p) => s + p.lines.length, 0) } }]);
  return prepareInvoices(trx, tenantId, body.partnerCode, parsed);
}
