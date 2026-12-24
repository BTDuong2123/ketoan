/** Phiếu chuyển tiền giữa các quỹ. */
import { ingestDocumentSchema } from '@ketoan/contracts';
import { db, toNumber } from '../../db/client.js';
import { AppError, Errors } from '../../core/errors.js';
import { writeAudit } from '../../core/audit.js';
import { type AuthContext } from '../../core/auth.js';
import { documentRepository } from './document.repository.js';
import { confirmationMatches, isoTime, loadReceiptConfirmation } from './receipt-confirmation.js';
import { sql } from 'kysely';
import { documentIngest } from './document-ingest.js';
import { describe } from './document-posting.js';

/** Phiếu chuyển tiền: xác nhận đã nhận. */
export const cashTransfers = {
  /**
   * Kế toán xác nhận nơi nhận đã nhận tiền của phiếu chuyển tiền "sent" (chỉ người dùng, không qua khoá API — nhân
   * viên cửa hàng / hệ thống bán hàng không xác nhận). Lưu xác nhận kèm số tiền, chi nhánh nhận, ngân hàng nhận rồi định
   * khoản (lại) ngay: thêm bút toán nơi nhận.
   */
  async confirmReceipt(auth: AuthContext, id: string, note = '') {
    if (auth.kind !== 'user') throw Errors.forbidden('Chỉ kế toán (người dùng đăng nhập) mới xác nhận đã nhận tiền');
    const row = await documentRepository.findById(db, auth.tenantId, id);
    if (!row) throw Errors.notFound('chứng từ');
    if (row.doc_type !== 'cash_transfer') throw Errors.validation('Chỉ phiếu chuyển tiền mới xác nhận đã nhận tiền');
    if (row.status === 'cancelled' || row.cancel_requested_at) throw Errors.validation('Phiếu đã huỷ / chờ huỷ: không xác nhận được');
    const parsed = ingestDocumentSchema.safeParse(row.payload);
    if (!parsed.success || parsed.data.docType !== 'cash_transfer') throw Errors.validation('Nội dung phiếu chuyển tiền không hợp lệ');
    const doc = parsed.data;
    if (doc.toBranchCode === doc.branchCode) throw Errors.validation('Chuyển tiền trong một chi nhánh không cần xác nhận nhận tiền');
    if (doc.status === 'received') throw Errors.validation('Hệ thống nguồn đã báo nơi nhận nhận tiền: không cần xác nhận');
    const before = await loadReceiptConfirmation(db, row.id);
    if (before && confirmationMatches(doc, before)) throw Errors.conflict(`Phiếu ${row.doc_no} đã được xác nhận lúc ${before.confirmedAt} bởi ${before.confirmedBy}`);
    await db.transaction().execute(async (trx) => {
      const values = { amount: doc.totals.total, to_branch_code: doc.toBranchCode, to_bank_code: doc.toBankCode ?? '', note: note.trim(), confirmed_by: auth.actorName, confirmed_at: new Date() };
      await trx.insertInto('cash_transfer_confirmations').values({ tenant_id: auth.tenantId, event_id: row.id, ...values })
        .onConflict((oc) => oc.column('event_id').doUpdateSet(values)).execute();
      await writeAudit(trx, { tenantId: auth.tenantId, actor: auth.actor, action: 'cash_transfer.confirm_receipt', objectType: 'accounting_event', objectId: row.doc_no, before: before ?? null, after: values });
    });
    return { confirmed: true, posting: await documentIngest.postMany(auth, [row.id], true) };
  },

  /** Bỏ xác nhận đã nhận tiền (xác nhận nhầm): định khoản lại, bút toán nơi nhận bị đảo. */
  async unconfirmReceipt(auth: AuthContext, id: string) {
    if (auth.kind !== 'user') throw Errors.forbidden('Chỉ kế toán (người dùng đăng nhập) mới bỏ xác nhận');
    const row = await documentRepository.findById(db, auth.tenantId, id);
    if (!row) throw Errors.notFound('chứng từ');
    const before = await loadReceiptConfirmation(db, row.id);
    if (!before) throw Errors.validation(`Phiếu ${row.doc_no} chưa được xác nhận`);
    await db.transaction().execute(async (trx) => {
      await trx.deleteFrom('cash_transfer_confirmations').where('event_id', '=', row.id).execute();
      await writeAudit(trx, { tenantId: auth.tenantId, actor: auth.actor, action: 'cash_transfer.unconfirm_receipt', objectType: 'accounting_event', objectId: row.doc_no, before, after: null });
    });
    const posting = row.status === 'cancelled' ? null : await documentIngest.postMany(auth, [row.id], true);
    return { confirmed: false, posting };
  },

  /**
   * Màn Q2 "Phiếu chuyển tiền" (phân hệ Quỹ): phiếu chuyển tiền giữa chi nhánh trong khoảng ngày, kèm trạng thái nhận
   * tiền — waiting (chờ kế toán xác nhận) · confirmed (kế toán đã xác nhận) · invalid (xác nhận cũ hết hiệu lực vì phiếu
   * đã đổi) · source (hệ thống nguồn đã báo nhận). Chi nhánh lọc theo nơi chuyển HOẶC nơi nhận. Không lấy phiếu đã huỷ.
   */
  async listCashTransfers(auth: AuthContext, q: { from: string; to: string; branchCodes?: string[]; receipt?: 'waiting' | 'confirmed' | 'all' }) {
    const rows = await sql<{ id: string; doc_key: string; doc_no: string; doc_date: string; status: string; version: number; posted_version: number | null; error_message: string | null;
      cancel_requested_at: Date | null; branch_code: string; branch_name: string; payload: Record<string, unknown>; total: string;
      c_amount: string | null; c_to_branch: string | null; c_to_bank: string | null; c_note: string | null; c_by: string | null; c_at: Date | null }>`
      SELECT d.id, d.doc_key, d.doc_no, d.doc_date::text AS doc_date, d.status, d.version, d.posted_version, d.error_message, d.cancel_requested_at,
             b.code AS branch_code, b.name AS branch_name, d.payload, d.total,
             c.amount AS c_amount, c.to_branch_code AS c_to_branch, c.to_bank_code AS c_to_bank, c.note AS c_note, c.confirmed_by AS c_by, c.confirmed_at AS c_at
        FROM accounting_events d
        JOIN branches b ON b.id = d.branch_id
        LEFT JOIN cash_transfer_confirmations c ON c.event_id = d.id
       WHERE d.tenant_id = ${auth.tenantId} AND d.doc_type = 'cash_transfer' AND d.status <> 'cancelled'
         AND d.doc_date BETWEEN ${q.from}::date AND ${q.to}::date
         ${q.branchCodes?.length ? sql`AND (b.code IN (${sql.join(q.branchCodes)}) OR d.payload->>'toBranchCode' IN (${sql.join(q.branchCodes)}))` : sql``}
       ORDER BY d.doc_date DESC, d.id DESC`.execute(db);
    const toNames = new Map((await db.selectFrom('branches').select(['code', 'name']).where('tenant_id', '=', auth.tenantId)
      .where('code', 'in', [...new Set(rows.rows.map((r) => String(r.payload?.toBranchCode ?? '')).filter(Boolean)), '-']).execute()).map((b) => [b.code, b.name]));
    const out = rows.rows.map((r) => {
      const p = r.payload as Record<string, string | undefined>;
      const parsed = ingestDocumentSchema.safeParse(r.payload);
      const c = r.c_by !== null ? { amount: toNumber(r.c_amount ?? 0), toBranchCode: r.c_to_branch ?? '', toBankCode: r.c_to_bank ?? '', note: r.c_note ?? '', confirmedBy: r.c_by, confirmedAt: isoTime(r.c_at) } : null;
      const valid = Boolean(c && parsed.success && confirmationMatches(parsed.data, c));
      const sameBranch = p.toBranchCode === r.branch_code;
      const receipt = p.status === 'received' || sameBranch ? 'source' : valid ? 'confirmed' : c ? 'invalid' : 'waiting';
      return {
        id: String(r.id), docKey: r.doc_key, docNo: r.doc_no, docDate: r.doc_date, status: r.status, version: r.version, postedVersion: r.posted_version,
        errorMessage: r.error_message, cancelRequestedAt: r.cancel_requested_at,
        fromBranchCode: r.branch_code, fromBranchName: r.branch_name, toBranchCode: p.toBranchCode ?? '', toBranchName: toNames.get(p.toBranchCode ?? '') ?? '',
        fromBankCode: p.fromBankCode ?? '', toBankCode: p.toBankCode ?? '', fromMethodCode: p.fromMethodCode ?? 'TM', toMethodCode: p.toMethodCode ?? 'TM',
        reasonCode: p.reasonCode ?? '', toReasonCode: p.toReasonCode ?? '', description: p.description ?? '', total: toNumber(r.total),
        receipt, confirmedBy: valid ? c!.confirmedBy : null, confirmedAt: valid ? c!.confirmedAt : null, confirmNote: valid ? c!.note : null,
      };
    });
    return q.receipt === 'waiting' ? out.filter((r) => r.receipt === 'waiting' || r.receipt === 'invalid')
      : q.receipt === 'confirmed' ? out.filter((r) => r.receipt === 'confirmed' || r.receipt === 'source') : out;
  },

  /** Xác nhận đã nhận tiền nhiều phiếu một lần (màn Q2): từng phiếu một, lỗi phiếu nào ghi phiếu đó. */
  async confirmReceipts(auth: AuthContext, ids: string[], note = '') {
    let confirmed = 0;
    const errors: { id: string; message: string }[] = [];
    for (const id of ids) {
      try {
        const r = await cashTransfers.confirmReceipt(auth, id, note);
        if (r.posting.errors.length) errors.push({ id, message: r.posting.errors.map((e) => `${e.docNo}: ${e.message}`).join('; ') });
        else confirmed++;
      } catch (e) {
        errors.push({ id, message: e instanceof AppError ? describe(e) : (e as Error).message });
      }
    }
    return { confirmed, errors };
  },

  /** Xác nhận nhận tiền theo docKey (hệ thống bán hàng đọc để hiện "Kế toán đã xác nhận" và khoá sửa phiếu). */
  async receiptConfirmations(auth: AuthContext, docKeys: string[]) {
    if (!docKeys.length) return [];
    const rows = await db
      .selectFrom('cash_transfer_confirmations as c')
      .innerJoin('accounting_events as d', 'd.id', 'c.event_id')
      .select(['d.doc_key', 'd.payload', 'c.amount', 'c.to_branch_code', 'c.to_bank_code', 'c.note', 'c.confirmed_by', 'c.confirmed_at'])
      .where('c.tenant_id', '=', auth.tenantId)
      .where('d.doc_key', 'in', docKeys)
      .execute();
    return rows.map((r) => {
      const parsed = ingestDocumentSchema.safeParse(r.payload);
      const c = { amount: toNumber(r.amount), toBranchCode: r.to_branch_code, toBankCode: r.to_bank_code, note: r.note, confirmedBy: r.confirmed_by, confirmedAt: isoTime(r.confirmed_at) };
      return { docKey: r.doc_key, ...c, valid: parsed.success && confirmationMatches(parsed.data, c) };
    });
  },
};
