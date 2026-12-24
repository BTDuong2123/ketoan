/** Tra cứu, cấp số, lưu hoá đơn thuế của phiếu nhập tay. */
import { VOUCHER_PREFIX, type DimensionKind, type DocType } from '@ketoan/contracts';
import { sql } from 'kysely';
import { type Db } from '../../db/client.js';
import { Errors } from '../../core/errors.js';
import { type AuthContext } from '../../core/auth.js';
import { accountRepository } from '../accounts/account.repository.js';
import { ledgerService } from '../ledger/ledger.service.js';
import { applyTaxFlags } from '../tax-info/tax-patch.js';
import type { ManualType } from './voucher-types.js';
import type { ManualDoc, BuildContext } from './voucher-build.js';

export async function nextDocNo(trx: Db, tenantId: string, docType: ManualType, year: number): Promise<string> {
  const row = await trx
    .insertInto('document_sequences')
    .values({ tenant_id: tenantId, doc_type: docType, year, last_no: 1 })
    .onConflict((oc) => oc.columns(['tenant_id', 'doc_type', 'year']).doUpdateSet({ last_no: sql`document_sequences.last_no + 1` }))
    .returning('last_no')
    .executeTakeFirstOrThrow();
  return `${VOUCHER_PREFIX[docType]}${String(year).slice(2)}-${String(row.last_no).padStart(6, '0')}`;
}

/** Tra mã đối tượng → id; mã không có trong danh mục thì báo lỗi rõ. */
export async function resolvePartners(trx: Db, tenantId: string, codes: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(codes.filter(Boolean))];
  if (!unique.length) return new Map();
  const rows = await trx.selectFrom('partners').select(['id', 'code']).where('tenant_id', '=', tenantId).where('code', 'in', unique).execute();
  const map = new Map(rows.map((r) => [r.code, r.id]));
  const missing = unique.filter((c) => !map.has(c));
  if (missing.length) throw Errors.validation(`Mã đối tượng này không tồn tại: ${missing.join(', ')}`);
  return map;
}

/** Phiếu mới không dùng đối tượng đã khoá (sửa phiếu cũ thì vẫn được, để chữa sổ). */
export async function assertActivePartners(trx: Db, tenantId: string, codes: string[]): Promise<void> {
  const unique = [...new Set(codes.filter(Boolean))];
  if (!unique.length) return;
  const locked = await trx.selectFrom('partners').select('code').where('tenant_id', '=', tenantId).where('code', 'in', unique).where('is_active', '=', false).execute();
  if (locked.length) throw Errors.validation(`Đối tượng đã khoá, không dùng cho phiếu mới: ${locked.map((p) => p.code).join(', ')}`);
}

export async function branchIdOf(trx: Db, tenantId: string, code: string): Promise<string> {
  const row = await trx.selectFrom('branches').select(['id', 'is_active']).where('tenant_id', '=', tenantId).where('code', '=', code).executeTakeFirst();
  if (!row) throw Errors.validation(`Chi nhánh ${code} chưa khai báo trong danh mục`);
  if (!row.is_active) throw Errors.validation(`Chi nhánh ${code} đã ngừng sử dụng`);
  return row.id;
}

/** Nạp các danh mục cần để kiểm tra và dựng dòng. */
async function loadContext(trx: Db, tenantId: string, doc: ManualDoc): Promise<BuildContext> {
  const accounts = await accountRepository.mapByCode(trx, tenantId);
  const partners = await resolvePartners(trx, tenantId, doc.partnerCodes);
  const dimRows = await trx.selectFrom('dimensions').select(['kind', 'code']).where('tenant_id', '=', tenantId).where('is_active', '=', true).execute();
  const taxRows = await trx.selectFrom('tax_codes').selectAll().where('tenant_id', '=', tenantId).where('is_active', '=', true).execute();
  const reasonRows = doc.reasonCode ? await trx.selectFrom('posting_reasons').select('code').where('tenant_id', '=', tenantId).where('code', '=', doc.reasonCode).execute() : [];
  const dims: BuildContext['dims'] = { cost_item: new Set(), department: new Set(), contract: new Set(), employee: new Set(), case: new Set(), project: new Set(), capital_source: new Set(), tool_group: new Set(), usage_purpose: new Set() };
  for (const d of dimRows) dims[d.kind as DimensionKind]?.add(d.code);
  return {
    accounts,
    partners,
    dims,
    taxCodes: new Map(taxRows.map((t) => [t.code, { code: t.code, rate: Number(t.rate), direction: t.direction, accountCode: t.account_code, reportGroup: t.report_group }])),
    reasons: new Set(reasonRows.map((r) => r.code)),
  };
}

/** Ghi lại sổ hoá đơn của chứng từ: xoá bản cũ, thêm hoá đơn kê trên các dòng. */
async function saveTaxInvoices(trx: Db, auth: AuthContext, a: { docId: string; branchId: string; docNo: string; doc: ManualDoc; ctx: BuildContext }): Promise<void> {
  await trx.deleteFrom('tax_invoices').where('event_id', '=', a.docId).execute();
  if (!a.doc.taxInvoices) return;
  for (const inv of a.doc.taxInvoices(a.ctx)) {
    const row = await trx
      .insertInto('tax_invoices')
      .values({
        tenant_id: auth.tenantId, branch_id: a.branchId, direction: inv.direction, event_id: a.docId, doc_type: a.doc.docType, doc_no: a.docNo, doc_date: a.doc.docDate,
        invoice_no: inv.invoiceNo, invoice_serial: inv.serial, invoice_form: inv.form, invoice_date: inv.date, status: 'valid',
        partner_id: a.ctx.partners.get(a.doc.partnerCode ?? '') ?? null, buyer_name: inv.partnerName, buyer_tax_code: inv.partnerTaxCode, buyer_address: '',
        total_before_tax: inv.amount, total_tax: inv.tax, sign: 1,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    await trx
      .insertInto('tax_invoice_lines')
      .values({ tax_invoice_id: row.id, line_no: 1, sku: '', name: inv.description, unit: '', qty: 0, amount_before_tax: inv.amount, tax_code: inv.taxCode, tax_rate: inv.rate, report_group: inv.reportGroup, tax_amount: inv.tax })
      .execute();
  }
}

/** Ghi bút toán của chứng từ vào sổ kế toán. */
export async function postEntries(trx: Db, auth: AuthContext, a: { docId: string; version: number; branchId: string; docNo: string; doc: ManualDoc }): Promise<string[]> {
  const { doc } = a;
  const ctx = await loadContext(trx, auth.tenantId, doc);
  const { accounts, partners } = ctx;
  const lines = doc.buildLines(ctx);
  await saveTaxInvoices(trx, auth, { docId: a.docId, branchId: a.branchId, docNo: a.docNo, doc, ctx });
  await applyTaxFlags(trx, a.docId);
  const ids: string[] = [];
  {
    const posted = await ledgerService.post(
      trx,
      auth.tenantId,
      auth.actor,
      {
        branchId: a.branchId,
        docType: doc.docType as DocType,
        docNo: a.docNo,
        invoiceNo: null,
        docDate: doc.docDate,
        postingDate: doc.docDate,
        partnerId: partners.get(doc.partnerCode ?? '') ?? null,
        reasonCode: doc.reasonCode ?? null,
        description: doc.description,
        sourceDocumentId: a.docId,
        sourceVersion: a.version,
        lines,
      },
      accounts,
    );
    ids.push(posted.id);
  }
  return ids;
}
