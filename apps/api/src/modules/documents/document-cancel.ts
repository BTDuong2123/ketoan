/** Huỷ chứng từ, bỏ định khoản. */
import { assertDateRules } from '../../core/date-rules.js';
import { isAutoMode } from '../../core/posting-modes.js';
import { db } from '../../db/client.js';
import { Errors } from '../../core/errors.js';
import { writeAudit } from '../../core/audit.js';
import { assertCanModify, type AuthContext } from '../../core/auth.js';
import { inventoryMovementRepository } from '../inventory/inventory-movement.repository.js';
import { taxInvoiceRepository } from '../tax-invoices/tax-invoice.repository.js';
import { documentRepository } from './document.repository.js';
import { reverseActiveEntries, logPosting, UNPOST_ELSEWHERE } from './document-posting.js';

/** Huỷ chứng từ, bỏ định khoản. */
export const documentCancel = {
  /**
   * Hệ thống nguồn báo phiếu đã xoá: KHÔNG huỷ ngay mà đưa chứng từ về cổng chờ ở trạng thái Chờ huỷ (sổ giữ nguyên),
   * ghi nhật ký; kế toán xem trước rồi định khoản mới huỷ. Chứng từ đã huỷ / đã chờ huỷ thì thôi.
   */
  async requestCancel(auth: AuthContext, docKey: string, reason: string): Promise<{ requested: boolean; reversed: number; cancelled?: boolean }> {
    return db.transaction().execute(async (trx) => {
      const row = await documentRepository.findByKeyForUpdate(trx, auth.tenantId, docKey);
      if (!row) throw Errors.notFound(`chứng từ ${docKey}`);
      if (row.status === 'cancelled') return { requested: false, reversed: 0 };
      // Loại chứng từ đặt chế độ "Tự động": nguồn báo xoá / bỏ duyệt thì huỷ luôn (ghi số âm bút toán), như lúc tự định
      // khoản khi phiếu tới. Chế độ "Chờ định khoản": vào cổng chờ (Chờ huỷ), kế toán định khoản huỷ ở ACC14.
      if (await isAutoMode(trx, auth.tenantId, row.doc_type)) {
        const reversed = await reverseActiveEntries(trx, auth.tenantId, auth.actor, row.id, `Huỷ chứng từ: ${reason}`);
        await taxInvoiceRepository.removeForDocument(trx, row.id);
        await inventoryMovementRepository.removeForDocument(trx, row.id);
        await documentRepository.update(trx, row.id, { status: 'cancelled', error_message: reason, cancel_requested_at: null, cancel_reason: null });
        await logPosting(trx, { tenantId: auth.tenantId, eventId: row.id, docType: row.doc_type, docNo: row.doc_no, version: row.version, action: 'cancel', reversed, message: `Tự động huỷ (chế độ Tự động): ${reason}`, actor: auth.actor });
        return { requested: true, reversed, cancelled: true };
      }
      if (row.cancel_requested_at) return { requested: false, reversed: 0 };
      await documentRepository.update(trx, row.id, { status: 'pending', cancel_requested_at: new Date(), cancel_reason: reason });
      await logPosting(trx, { tenantId: auth.tenantId, eventId: row.id, docType: row.doc_type, docNo: row.doc_no, version: row.version, action: 'cancel_request', message: reason, actor: auth.actor });
      return { requested: true, reversed: 0 as const };
    });
  },

  /** Huỷ chứng từ: đảo bút toán, bỏ khỏi sổ hoá đơn. */
  async cancel(auth: AuthContext, docKey: string, reason: string): Promise<{ reversed: number }> {
    return db.transaction().execute(async (trx) => {
      const row = await documentRepository.findByKeyForUpdate(trx, auth.tenantId, docKey);
      if (!row) throw Errors.notFound(`chứng từ ${docKey}`);
      if (row.status === 'cancelled') return { reversed: 0 };
      assertCanModify(auth, row, 'huỷ');
      await assertDateRules(trx, auth, 'huỷ', [row.doc_date]);
      const reversed = await reverseActiveEntries(trx, auth.tenantId, auth.actor, row.id, `Huỷ chứng từ: ${reason}`);
      await taxInvoiceRepository.removeForDocument(trx, row.id);
      await inventoryMovementRepository.removeForDocument(trx, row.id);
      await documentRepository.update(trx, row.id, { status: 'cancelled', error_message: reason });
      await logPosting(trx, { tenantId: auth.tenantId, eventId: row.id, docType: row.doc_type, docNo: row.doc_no, version: row.version, action: 'cancel', reversed, message: reason, actor: auth.actor });
      await writeAudit(trx, { tenantId: auth.tenantId, actor: auth.actor, action: 'document.cancel', objectType: 'source_document', objectId: docKey, after: { reason } });
      return { reversed };
    });
  },

  /**
   * Bỏ định khoản (nút Xoá ở màn Chứng từ kế toán — phần mềm cũ xoá bút toán, giữ phiếu gốc): đảo bút toán đang hiệu lực, gỡ sổ
   * hoá đơn / biến động kho như khi huỷ, nhưng chứng từ về "Chờ định khoản" (ACC14) để định khoản lại thay vì huỷ.
   * Chỉ chứng từ do hệ thống nguồn gửi sang (định khoản lại được ở ACC14); phiếu lập tay, kết chuyển, giá vốn, khấu hao… thì
   * sửa / huỷ ở màn của chúng.
   */
  async unpost(auth: AuthContext, id: string, reason: string): Promise<{ reversed: number }> {
    return db.transaction().execute(async (trx) => {
      const found = await documentRepository.findById(trx, auth.tenantId, id);
      if (!found) throw Errors.notFound('chứng từ');
      const row = (await documentRepository.findByKeyForUpdate(trx, auth.tenantId, found.doc_key))!;
      if (row.source_system === 'manual') throw Errors.validation(`${row.doc_no}: ${UNPOST_ELSEWHERE[row.doc_type] ?? 'phiếu lập tay — sửa hoặc huỷ ở màn phiếu của nó'}`);
      if (row.status === 'cancelled') throw Errors.validation(`${row.doc_no}: chứng từ đã huỷ`);
      assertCanModify(auth, row, 'huỷ');
      await assertDateRules(trx, auth, 'huỷ', [row.doc_date]);
      const reversed = await reverseActiveEntries(trx, auth.tenantId, auth.actor, row.id, `Bỏ định khoản: ${reason}`);
      await taxInvoiceRepository.removeForDocument(trx, row.id);
      await inventoryMovementRepository.removeForDocument(trx, row.id);
      await documentRepository.update(trx, row.id, { status: 'pending', posted_at: null, posted_version: null, error_message: `Bỏ định khoản: ${reason}` });
      await logPosting(trx, { tenantId: auth.tenantId, eventId: row.id, docType: row.doc_type, docNo: row.doc_no, version: row.version, action: 'unpost', reversed, message: reason, actor: auth.actor });
      await writeAudit(trx, { tenantId: auth.tenantId, actor: auth.actor, action: 'document.unpost', objectType: 'source_document', objectId: row.doc_key, after: { reason, reversed } });
      return { reversed };
    });
  },
};
