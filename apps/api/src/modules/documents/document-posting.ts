/** Định khoản một chứng từ vào sổ: ghi, đảo bút toán cũ, ghi lỗi. */
import { needsApproval } from '../../core/posting-modes.js';
import { isTradeDocument, type IngestDocument, type IngestResult } from '@ketoan/contracts';
import { db, type Db } from '../../db/client.js';
import { AppError, Errors } from '../../core/errors.js';
import { type AuthContext } from '../../core/auth.js';
import { accountRepository } from '../accounts/account.repository.js';
import { ledgerRepository } from '../ledger/ledger.repository.js';
import { ledgerService } from '../ledger/ledger.service.js';
import { hasTaxInvoice, postingService } from '../posting/posting.service.js';
import { inventoryMovementRepository } from '../inventory/inventory-movement.repository.js';
import { taxInvoiceRepository } from '../tax-invoices/tax-invoice.repository.js';
import { settleByInvoiceKeys, settleLinkedTo, settleOffsets } from '../debts/debt.service.js';
import { documentRepository } from './document.repository.js';
import { applyTaxFlags, applyTaxPatch, loadTaxPatch } from '../tax-info/tax-patch.js';
import { applyReceiptConfirmation, loadReceiptConfirmation } from './receipt-confirmation.js';
import { findBranch, documentPartnerId, ensureEmployee, stockContext, linkReturnToOriginal, ensureProducts, loadTaxCodes, costAtSalePrice, assertTotals, findBranchId } from './document-context.js';

/** Đảo mọi bút toán còn hiệu lực của chứng từ. */
/** Chứng từ hệ thống tự sinh / lập tay: bỏ định khoản ở màn nào. */
export const UNPOST_ELSEWHERE: Record<string, string> = {
  closing: 'chứng từ kết chuyển — huỷ ở Kết chuyển lãi/lỗ (ACC6)',
  cogs: 'chứng từ giá vốn — tính lại ở Tính giá vốn (ACC49)',
  depreciation: 'chứng từ khấu hao, phân bổ — tính lại ở ACC31',
  opening: 'số dư đầu kỳ — sửa hoặc huỷ ở Số dư tài khoản (ACC15)',
};

export async function reverseActiveEntries(trx: Db, tenantId: string, actor: string, sourceDocumentId: string, reason: string): Promise<number> {
  const active = await ledgerRepository.findActiveEntriesBySource(trx, tenantId, sourceDocumentId);
  return reverseEntries(trx, tenantId, actor, active.map((e) => e.id), reason);
}

async function reverseEntries(trx: Db, tenantId: string, actor: string, ids: string[], reason: string): Promise<number> {
  if (!ids.length) return 0;
  const accounts = await accountRepository.mapByCode(trx, tenantId);
  for (const id of ids) await ledgerService.reverse(trx, tenantId, actor, id, accounts, reason);
  return ids.length;
}

/** Xử lý một chứng từ đã qua kiểm khuôn. */
/** Ghi một dòng nhật ký định khoản (posting_log). */
export async function logPosting(trx: Db, v: {
  tenantId: string; eventId: string; docType: string; docNo: string; version: number;
  action: 'receive' | 'post' | 'repost' | 'error' | 'cancel' | 'cancel_request' | 'unpost'; entryIds?: string[]; reversed?: number; total?: number | null; message?: string | null; actor: string;
}): Promise<void> {
  await trx.insertInto('posting_log').values({
    tenant_id: v.tenantId, event_id: v.eventId, doc_type: v.docType, doc_no: v.docNo, version: v.version, action: v.action,
    entry_ids: v.entryIds ?? [], reversed: v.reversed ?? 0, total: v.total === undefined || v.total === null ? null : String(v.total), message: v.message ?? null, actor: v.actor,
  }).execute();
}

/**
 * Nhận và (nếu được) định khoản một chứng từ trong giao dịch có sẵn. Mọi nguồn — kéo qua kết nối (hold: luôn chờ), hệ thống
 * bán hàng đẩy vào cổng chờ, trạm ACC14 định khoản (post) — đều qua đây.
 *
 * 1. Lưu chứng từ gốc: chứng từ mới thì thêm; phiên bản mới thì cất phiên bản cũ (accounting_event_versions) rồi ghi đè.
 *    Danh sách chứng từ (trạm ACC14) luôn thấy nội dung MỚI NHẤT.
 * 2. Định khoản ngay hay chờ: loại chứng từ đặt chế độ "chờ định khoản" (mặc định) thì dừng ở đây — status 'pending',
 *    bút toán của phiên bản cũ (nếu có) vẫn giữ nguyên trong sổ; kế toán định khoản ở trạm (opts.post).
 * 3. Định khoản: đảo (ghi số âm) bút toán đang có hiệu lực, ghi bút toán theo nội dung mới nhất, ghi các bảng phụ
 *    (sổ hoá đơn, số liệu bán hàng, hàng vào / ra kho); posted_version = phiên bản vừa định khoản. Không xoá gì.
 * Mỗi bước ghi nhật ký định khoản (posting_log).
 */
export async function postDocumentIn(trx: Db, auth: AuthContext, doc: IngestDocument, opts: { force?: boolean; post?: boolean; hold?: boolean } = {}): Promise<IngestResult> {
  const branch = await findBranch(trx, auth.tenantId, doc.branchCode);
  const branchId = branch.id;
  const partnerId = await documentPartnerId(trx, auth.tenantId, doc);
  if (doc.employee?.code) await ensureEmployee(trx, auth.tenantId, doc.employee.code, doc.employee.name);
  const stock = await stockContext(trx, auth.tenantId, doc, branch);
  const existing = await documentRepository.findByKeyForUpdate(trx, auth.tenantId, doc.docKey);

  if (existing) {
    if (existing.version > doc.version) {
      throw Errors.conflict(`Đã có phiên bản ${existing.version} mới hơn phiên bản gửi lên (${doc.version})`);
    }
    if (existing.version === doc.version && (existing.status === 'posted' || existing.status === 'pending') && !opts.force && !opts.post) {
      return { docKey: doc.docKey, version: doc.version, status: 'unchanged' as const };
    }
  }

  // Thông tin thuế kế toán đã bổ sung (ACC78): hoá đơn về muộn, sửa ký hiệu, người bán… Nội dung gốc vẫn lưu nguyên.
  // Kế toán xác nhận đã nhận tiền (phiếu chuyển tiền "sent"): ghi như "received" nếu còn khớp nội dung.
  const eff = applyReceiptConfirmation(
    applyTaxPatch(doc, existing ? await loadTaxPatch(trx, existing.id) : undefined),
    existing ? await loadReceiptConfirmation(trx, existing.id) : undefined,
  );
  const fields = {
    source_system: doc.sourceSystem,
    version: doc.version,
    doc_type: doc.docType,
    branch_id: branchId,
    doc_no: doc.docNo,
    doc_date: doc.docDate.slice(0, 10),
    partner_id: partnerId,
    invoice_no: eff.invoice?.no ?? null,
    total: doc.totals.total,
    payload: JSON.stringify(doc),
  };

  let docId: string;
  const newVersion = !existing || existing.version !== doc.version;
  if (existing) {
    docId = existing.id;
    if (existing.version !== doc.version) await documentRepository.archiveVersion(trx, existing.id, existing.version, existing.payload, existing.received_at);
    // Nguồn gửi lại phiếu (phiên bản mới) sau khi đã báo xoá: phiếu còn → bỏ đánh dấu Chờ huỷ.
    await documentRepository.update(trx, existing.id, { ...fields, received_at: new Date(), ...(newVersion ? { cancel_requested_at: null, cancel_reason: null } : {}) });
  } else {
    docId = (await documentRepository.insert(trx, { tenant_id: auth.tenantId, doc_key: doc.docKey, created_by: auth.actor, ...fields })).id;
  }
  const log = (action: 'receive' | 'post' | 'repost', extra: { entryIds?: string[]; reversed?: number; message?: string } = {}) =>
    logPosting(trx, { tenantId: auth.tenantId, eventId: docId, docType: doc.docType, docNo: doc.docNo, version: doc.version, action, total: doc.totals.total, actor: auth.actor, ...extra });

  // Chưa định khoản: chờ ở trạm ACC14.
  // hold: chứng từ kéo về từ hệ thống kết nối luôn chờ, không theo chế độ định khoản của loại chứng từ.
  if (!opts.post && (opts.hold || (await needsApproval(trx, auth.tenantId, doc.docType)))) {
    await documentRepository.update(trx, docId, { status: 'pending', error_code: null, error_message: null });
    if (newVersion) await log('receive', existing?.posted_version ? { message: `Phiên bản mới; sổ đang theo phiên bản ${existing.posted_version}` } : {});
    return { docKey: doc.docKey, version: doc.version, status: 'pending' as const };
  }

  // Đổi trả chỉ trong cùng một shop: phiếu hoàn được đối trừ phải cùng chi nhánh với đơn bán.
  if (doc.docType === 'sale' && doc.offsets.length) {
    const rets = await trx.selectFrom('accounting_events').select(['doc_no', 'branch_id']).where('tenant_id', '=', auth.tenantId).where('doc_key', 'in', doc.offsets.map((o) => o.docKey)).execute();
    const other = rets.filter((r) => String(r.branch_id) !== String(branchId));
    if (other.length) throw Errors.validation(`Đối trừ phải cùng chi nhánh: phiếu hoàn ${other.map((r) => r.doc_no).join(', ')} thuộc chi nhánh khác`);
  }
  // Định khoản lại chỉ phần thay đổi: bút toán dựng lại trùng dấu vân tay với bút toán đang có hiệu lực thì giữ nguyên
  // (ví dụ thu thêm tiền / đổi hình thức thanh toán: bút toán bán hàng giữ, chỉ bút toán thu tiền đảo và ghi lại).
  const active = await ledgerRepository.findActiveEntriesBySource(trx, auth.tenantId, docId);
  const reuse = new Map<string, string[]>();
  for (const e of active) if (e.content_hash) reuse.set(e.content_hash, [...(reuse.get(e.content_hash) ?? []), String(e.id)]);
  // Trùng phần số liệu, chỉ khác thông tin đầu (vừa có số hoá đơn, đổi diễn giải…): cập nhật tại chỗ, không đảo (0062).
  const reuseBody = new Map<string, string[]>();
  for (const e of active) if (e.body_hash) reuseBody.set(e.body_hash, [...(reuseBody.get(e.body_hash) ?? []), String(e.id)]);
  const kept: string[] = [];
  const updated: string[] = [];
  const entryIds = await postingService.post(trx, eff, {
    tenantId: auth.tenantId,
    actor: auth.actor,
    sourceDocumentId: docId,
    sourceVersion: doc.version,
    branchId,
    partnerId,
    stock,
    reuse,
    reuseBody,
    kept,
    updated,
  });
  const keptSet = new Set(kept);
  const reversed = await reverseEntries(trx, auth.tenantId, auth.actor, active.map((e) => String(e.id)).filter((x) => !keptSet.has(x)), `Định khoản lại theo phiên bản ${doc.version}`);
  await linkReturnToOriginal(trx, auth, doc, entryIds);
  await ensureProducts(trx, auth.tenantId, doc);

  if (hasTaxInvoice(eff) && isTradeDocument(eff)) {
    await taxInvoiceRepository.saveForDocument(trx, { tenantId: auth.tenantId, branchId, sourceDocumentId: docId, partnerId, doc: eff, taxCodes: await loadTaxCodes(trx, auth.tenantId) });
    await applyTaxFlags(trx, docId);
  } else {
    await taxInvoiceRepository.removeForDocument(trx, docId);
  }
  await inventoryMovementRepository.saveForDocument(trx, { tenantId: auth.tenantId, branchId, toBranchId: stock?.toBranchId, eventId: docId, doc, pricedAtSale: await costAtSalePrice(trx, auth.tenantId, doc) });

  // Thanh toán theo hoá đơn: phiếu thanh toán ghép công nợ với đúng hoá đơn nó ghi trả; hoá đơn định khoản sau thì ghép
  // lại các phiếu thanh toán đã nhận trước.
  // Đổi trả: phiếu bán đối trừ phiếu hoàn (offsets) — chỉ đối trừ công nợ, không có tiền thật.
  if (doc.docType === 'customer_payment' || doc.docType === 'supplier_payment') await settleByInvoiceKeys(trx, auth.tenantId, docId, auth.actor);
  else if (isTradeDocument(doc)) {
    if (doc.docType === 'sale') await settleOffsets(trx, auth.tenantId, docId, auth.actor);
    await settleLinkedTo(trx, auth.tenantId, doc.docKey, auth.actor);
  }
  await documentRepository.update(trx, docId, { status: 'posted', posted_at: new Date(), posted_version: doc.version, error_code: null, error_message: null });
  const repost = Boolean(active.length);
  await log(repost ? 'repost' : 'post', { entryIds, reversed, message: repost ? (kept.length ? `Giữ ${kept.length} bút toán${updated.length ? ` (cập nhật thông tin đầu ${updated.length}: số hoá đơn, diễn giải…)` : ' không đổi'}${entryIds.length ? `; đảo ${reversed}, ghi ${entryIds.length} bút toán mới` : '; không có gì thay đổi'}` : `Đảo ${reversed}, ghi ${entryIds.length} bút toán mới`) : undefined });
  return { docKey: doc.docKey, version: doc.version, status: 'posted' as const, entryIds, kept: kept.length, updated: updated.length, reversed };
}

export async function processDocument(auth: AuthContext, doc: IngestDocument, opts: { force?: boolean; post?: boolean } = {}): Promise<IngestResult> {
  assertTotals(doc);
  try {
    return await db.transaction().execute((trx) => postDocumentIn(trx, auth, doc, opts));
  } catch (err) {
    if (!(err instanceof AppError) || err.code === 'CONFLICT' || err.code === 'VALIDATION_ERROR') throw err;
    await recordFailure(auth, doc, err);
    return { docKey: doc.docKey, version: doc.version, status: 'error', error: { code: err.code, message: describe(err) } };
  }
}

export function describe(err: AppError): string {
  const details = Array.isArray(err.details) ? `: ${err.details.join('; ')}` : '';
  return `${err.message}${details}`;
}

/** Lưu chứng từ ở trạng thái lỗi định khoản (giữ nguyên bút toán cũ nếu có) và ghi nhật ký. */
export async function recordFailure(auth: AuthContext, doc: IngestDocument, err: AppError): Promise<void> {
  await db.transaction().execute(async (trx) => {
    const branchId = await findBranchId(trx, auth.tenantId, doc.branchCode);
    const existing = await documentRepository.findByKeyForUpdate(trx, auth.tenantId, doc.docKey);
    const fields = {
      version: doc.version,
      doc_type: doc.docType,
      branch_id: branchId,
      doc_no: doc.docNo,
      doc_date: doc.docDate.slice(0, 10),
      invoice_no: doc.invoice?.no ?? null,
      total: doc.totals.total,
      payload: JSON.stringify(doc),
    };
    let id: string;
    if (existing) {
      id = existing.id;
      if (existing.version !== doc.version) await documentRepository.archiveVersion(trx, existing.id, existing.version, existing.payload, existing.received_at);
      await documentRepository.update(trx, existing.id, { ...fields, status: 'error', error_code: err.code, error_message: describe(err) });
    } else {
      const created = await documentRepository.insert(trx, { tenant_id: auth.tenantId, doc_key: doc.docKey, source_system: doc.sourceSystem, partner_id: null, created_by: auth.actor, ...fields });
      id = created.id;
      await documentRepository.update(trx, created.id, { status: 'error', error_code: err.code, error_message: describe(err) });
    }
    await logPosting(trx, { tenantId: auth.tenantId, eventId: id, docType: doc.docType, docNo: doc.docNo, version: doc.version, action: 'error', total: doc.totals.total, message: describe(err), actor: auth.actor });
  });
}
