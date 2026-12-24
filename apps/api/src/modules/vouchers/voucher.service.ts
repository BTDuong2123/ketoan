/**
 * Chứng từ kế toán nhập tay: phiếu thu, phiếu chi, phiếu báo có, phiếu báo nợ, phiếu kế toán,
 * và số dư tài khoản đầu kỳ.
 *
 * Dùng chung kho chứng từ gốc (accounting_events, source_system = 'manual') và cùng cửa ghi sổ
 * (ledgerService) với chứng từ nhận qua API, nên mọi sổ sách, báo cáo, khoá kỳ áp dụng như nhau.
 *
 * Luật:
 *  - Số phiếu để trống thì tự cấp (tiền tố theo loại + năm + số thứ tự); số tự nhập không được trùng.
 *  - Phiếu thu / chi phải đi qua tiền mặt; báo có / báo nợ phải đi qua tiền gửi (xem VOUCHER_MONEY).
 *  - Tài khoản theo dõi đối tượng thì phải có đối tượng (của dòng, hoặc đối tượng chung của phiếu).
 *  - Sửa phiếu: bút toán cũ được đảo bằng ghi số âm, ghi bút toán mới, phiên bản tăng 1.
 *    Loại phiếu và số phiếu không đổi được. Kỳ đã khoá thì không sửa, không huỷ được.
 *  - Huỷ phiếu: dùng chung documentService.cancel().
 */
import { assertDateRules } from '../../core/date-rules.js';
import { VOUCHER_TYPES, type OpeningInput, type VoucherInput, type VoucherType } from '@ketoan/contracts';
import { db, type Db } from '../../db/client.js';
import { Errors } from '../../core/errors.js';
import { writeAudit } from '../../core/audit.js';
import { assertCanModify, type AuthContext } from '../../core/auth.js';
import { settleFromEvent } from '../debts/debt.service.js';
import { accountRepository } from '../accounts/account.repository.js';
import { documentRepository } from '../documents/document.repository.js';
import { logPosting } from '../documents/document.service.js';
import { ledgerRepository } from '../ledger/ledger.repository.js';
import { ledgerService } from '../ledger/ledger.service.js';
import type { ManualType } from './voucher-types.js';
import { type ManualDoc, fromVoucher, fromOpening } from './voucher-build.js';
import { branchIdOf, nextDocNo, assertActivePartners, resolvePartners, postEntries } from './voucher-context.js';

export const isVoucherType = (t: string): t is VoucherType => (VOUCHER_TYPES as readonly string[]).includes(t);
export const isManualType = (t: string): t is ManualType => isVoucherType(t) || t === 'opening';

/**
 * Không cho lập chứng từ có ngày sau cuối tháng hiện tại, trừ khi kỳ kế toán của tháng đó đã được khai
 * (kế toán chủ động mở kỳ trước để lập chứng từ cho tháng sau).
 */
export async function assertNotFutureDate(trx: Db, tenantId: string, docDate: string) {
  const now = new Date();
  const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  const limit = `${endOfMonth.getFullYear()}-${String(endOfMonth.getMonth() + 1).padStart(2, '0')}-${String(endOfMonth.getDate()).padStart(2, '0')}`;
  if (docDate <= limit) return;
  const [y, m] = docDate.split('-').map(Number) as [number, number];
  const period = await trx.selectFrom('fiscal_periods').select('id').where('tenant_id', '=', tenantId).where('year', '=', y).where('month', '=', m).executeTakeFirst();
  if (!period) throw Errors.validation(`Ngày chứng từ ${docDate.split('-').reverse().join('/')} sau cuối tháng hiện tại. Muốn lập chứng từ cho tháng sau, hãy khai kỳ kế toán của tháng đó trước (Đóng / mở kỳ kế toán, tab Danh sách kỳ).`);
}

/** Lập chứng từ mới và ghi sổ ngay. */
async function createManual(auth: AuthContext, doc: ManualDoc) {
  return db.transaction().execute((trx) => createManualIn(trx, auth, doc));
}

/** Lập chứng từ trong giao dịch có sẵn (bút toán lặp: ghi kỳ đã sinh cùng giao dịch). */
async function createManualIn(trx: Db, auth: AuthContext, doc: ManualDoc) {
  {
    await assertNotFutureDate(trx, auth.tenantId, doc.docDate);
    await assertDateRules(trx, auth, 'lập', [doc.docDate]);
    const branchId = await branchIdOf(trx, auth.tenantId, doc.branchCode);
    const docNo = doc.docNo || (await nextDocNo(trx, auth.tenantId, doc.docType, Number(doc.docDate.slice(0, 4))));
    const docKey = `manual:${doc.docType}:${docNo}`;
    if (await documentRepository.findByKey(trx, auth.tenantId, docKey)) throw Errors.conflict(`Số phiếu ${docNo} đã tồn tại. Để trống ô số phiếu để hệ thống tự sinh số mới.`);

    await assertActivePartners(trx, auth.tenantId, doc.partnerCodes);
    const partners = await resolvePartners(trx, auth.tenantId, [doc.partnerCode ?? '']);
    const created = await documentRepository.insert(trx, {
      tenant_id: auth.tenantId,
      source_system: 'manual',
      created_by: auth.actor,
      doc_key: docKey,
      version: 1,
      doc_type: doc.docType,
      branch_id: branchId,
      doc_no: docNo,
      doc_date: doc.docDate,
      partner_id: partners.get(doc.partnerCode ?? '') ?? null,
      invoice_no: null,
      total: doc.total,
      payload: JSON.stringify({ ...doc.payload, docNo }),
    });
    const entryIds = await postEntries(trx, auth, { docId: created.id, version: 1, branchId, docNo, doc });
    if (doc.settle?.length) await settleFromEvent(trx, auth.tenantId, created.id, doc.settle, auth.actorName);
    const sourceDocKey = (doc.payload as { sourceDocKey?: string }).sourceDocKey;
    if (sourceDocKey) {
      const res = await trx.updateTable('reference_documents').set({ status: 'used', used_event_id: created.id, updated_at: new Date() }).where('tenant_id', '=', auth.tenantId).where('doc_key', '=', sourceDocKey).executeTakeFirst();
      if (!Number(res.numUpdatedRows)) throw Errors.validation(`Chứng từ nguồn ${sourceDocKey} không tồn tại`);
    }
    await documentRepository.update(trx, created.id, { status: 'posted', posted_at: new Date(), posted_version: 1 });
    await logPosting(trx, { tenantId: auth.tenantId, eventId: created.id, docType: doc.docType, docNo, version: 1, action: 'post', entryIds, total: doc.total, actor: auth.actor });
    await writeAudit(trx, { tenantId: auth.tenantId, actor: auth.actor, action: `${doc.docType}.create`, objectType: 'source_document', objectId: docKey, after: { total: doc.total } });
    return { id: created.id, docKey, docNo, version: 1, entryIds };
  }
}

/** Sửa chứng từ: đảo bút toán cũ (ghi số âm), ghi bút toán mới, tăng phiên bản. */
async function updateManual(auth: AuthContext, id: string, doc: ManualDoc) {
  return db.transaction().execute(async (trx) => {
    const found = await documentRepository.findById(trx, auth.tenantId, id);
    if (!found) throw Errors.notFound('phiếu');
    const row = (await documentRepository.findByKeyForUpdate(trx, auth.tenantId, found.doc_key))!;
    if (row.source_system !== 'manual' || !isManualType(row.doc_type)) throw Errors.conflict('Chỉ sửa được phiếu nhập tay; chứng từ nhận từ hệ thống khác phải sửa ở nơi phát sinh');
    if (row.status === 'cancelled') throw Errors.conflict('Phiếu đã huỷ, không sửa được');
    assertCanModify(auth, row, 'sửa');
    if (row.doc_type !== doc.docType) throw Errors.validation('Không đổi được loại phiếu');
    if (doc.docNo && doc.docNo !== row.doc_no) throw Errors.validation('Không đổi được số phiếu');
    await assertNotFutureDate(trx, auth.tenantId, doc.docDate);
    await assertDateRules(trx, auth, 'sửa', [row.doc_date, doc.docDate]);

    const branchId = await branchIdOf(trx, auth.tenantId, doc.branchCode);
    const version = row.version + 1;
    await documentRepository.archiveVersion(trx, row.id, row.version, row.payload, row.received_at);
    const accounts = await accountRepository.mapByCode(trx, auth.tenantId);
    const active = await ledgerRepository.findActiveEntriesBySource(trx, auth.tenantId, row.id);
    for (const e of active) {
      await ledgerService.reverse(trx, auth.tenantId, auth.actor, e.id, accounts, `Sửa phiếu sang phiên bản ${version}`);
    }
    const partners = await resolvePartners(trx, auth.tenantId, [doc.partnerCode ?? '']);
    await documentRepository.update(trx, row.id, {
      version,
      branch_id: branchId,
      doc_date: doc.docDate,
      partner_id: partners.get(doc.partnerCode ?? '') ?? null,
      total: doc.total,
      payload: JSON.stringify({ ...doc.payload, docNo: row.doc_no }),
      received_at: new Date(),
    });
    const entryIds = await postEntries(trx, auth, { docId: row.id, version, branchId, docNo: row.doc_no, doc });
    if (doc.settle) await settleFromEvent(trx, auth.tenantId, row.id, doc.settle, auth.actorName);
    await documentRepository.update(trx, row.id, { status: 'posted', posted_at: new Date(), posted_version: version });
    await logPosting(trx, { tenantId: auth.tenantId, eventId: row.id, docType: doc.docType, docNo: row.doc_no, version, action: 'repost', entryIds, reversed: active.length, total: doc.total, actor: auth.actor });
    await writeAudit(trx, { tenantId: auth.tenantId, actor: auth.actor, action: `${doc.docType}.update`, objectType: 'source_document', objectId: row.doc_key, after: { version, total: doc.total } });
    return { id: row.id, docKey: row.doc_key, docNo: row.doc_no, version, entryIds };
  });
}

export const voucherService = {
  create: (auth: AuthContext, input: VoucherInput) => createManual(auth, fromVoucher(input)),
  createIn: (trx: Db, auth: AuthContext, input: VoucherInput) => createManualIn(trx, auth, fromVoucher(input)),
  update: (auth: AuthContext, id: string, input: VoucherInput) => updateManual(auth, id, fromVoucher(input)),
  createOpening: (auth: AuthContext, input: OpeningInput) => createManual(auth, fromOpening(input)),
  updateOpening: (auth: AuthContext, id: string, input: OpeningInput) => updateManual(auth, id, fromOpening(input)),
};
