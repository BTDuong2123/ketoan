/** Nhận chứng từ và định khoản. */
import { assertDateRules } from '../../core/date-rules.js';
import { ingestDocumentSchema, type IngestResult } from '@ketoan/contracts';
import { db, toNumber } from '../../db/client.js';
import { AppError, Errors } from '../../core/errors.js';
import { type AuthContext } from '../../core/auth.js';
import { documentRepository } from './document.repository.js';
import { connectionService } from '../connections/connection.service.js';
import { processDocument, describe, postDocumentIn, recordFailure } from './document-posting.js';
import { documentCancel } from './document-cancel.js';

/** Nhận chứng từ và định khoản (một, nhiều, theo lô), xem trước bút toán. */
export const documentIngest = {
  /** Nhận một chứng từ (dữ liệu thô từ API). */
  async ingest(auth: AuthContext, input: unknown): Promise<IngestResult> {
    // Đẩy vào bằng khoá API: chuẩn hoá như chứng từ kéo qua kết nối cùng mã nguồn (đổi hình thức thanh toán…).
    const prep = auth.kind === 'apikey' ? await connectionService.prepareIncoming(auth.tenantId, input) : { doc: input };
    const raw = prep.doc;
    if (prep.skip) return { docKey: String((raw as { docKey?: unknown })?.docKey ?? '?'), version: Number((raw as { version?: unknown })?.version ?? 1), status: 'unchanged' };
    const parsed = ingestDocumentSchema.safeParse(raw);
    if (!parsed.success) throw Errors.validation('Chứng từ không đúng khuôn', parsed.error.flatten());
    return processDocument(auth, parsed.data);
  },

  /** Nhận nhiều chứng từ; mỗi chứng từ xử lý độc lập, lỗi chứng từ này không chặn chứng từ khác. */
  async ingestBatch(auth: AuthContext, raws: unknown[]): Promise<IngestResult[]> {
    const results: IngestResult[] = [];
    for (const raw of raws) {
      const key = (raw as { docKey?: string })?.docKey ?? '?';
      const version = Number((raw as { version?: number })?.version ?? 1);
      try {
        results.push(await documentIngest.ingest(auth, raw));
      } catch (err) {
        const e = err instanceof AppError ? err : Errors.posting((err as Error).message);
        results.push({ docKey: key, version, status: 'error', error: { code: e.code, message: describe(e) } });
      }
    }
    return results;
  },

  /**
   * Trạm định khoản (ACC14): định khoản các chứng từ đã chọn theo nội dung mới nhất.
   *   repost = false: chứng từ chờ định khoản / lỗi định khoản (chứng từ đã định khoản đúng phiên bản thì bỏ qua);
   *   repost = true : định khoản lại cả chứng từ đã định khoản (sau khi sửa cấu hình hạch toán).
   * Bút toán cũ được đảo bằng ghi số âm (lưu vết, có liên kết), không xoá. Mỗi chứng từ một giao dịch; chứng từ lỗi
   * chuyển sang trạng thái Lỗi định khoản, không chặn chứng từ khác. Phiếu thu chi, phiếu kế toán sửa ở chính phiếu.
   */
  async postMany(auth: AuthContext, ids: string[], repost: boolean): Promise<{ posted: number; unchanged: number; skipped: { docNo: string; message: string }[]; errors: { docNo: string; message: string }[] }> {
    let posted = 0;
    // Định khoản lại mà bút toán dựng lại trùng hệt bút toán đang có hiệu lực: giữ nguyên, không đảo / ghi lại.
    let unchanged = 0;
    const skipped: { docNo: string; message: string }[] = [];
    const errors: { docNo: string; message: string }[] = [];
    for (const id of ids) {
      const row = await documentRepository.findById(db, auth.tenantId, id);
      if (!row) { errors.push({ docNo: id, message: 'Không tìm thấy chứng từ' }); continue; }
      if (row.status === 'cancelled') { skipped.push({ docNo: row.doc_no, message: 'Chứng từ đã huỷ' }); continue; }
      if (row.cancel_requested_at) {
        // Chờ huỷ (phiếu đã xoá ở nguồn): định khoản = huỷ chứng từ.
        try {
          await documentCancel.cancel(auth, row.doc_key, row.cancel_reason || 'Phiếu đã xoá ở hệ thống nguồn');
          posted++;
        } catch (e) {
          errors.push({ docNo: row.doc_no, message: e instanceof AppError ? describe(e) : (e as Error).message });
        }
        continue;
      }
      if (!repost && row.status === 'posted' && row.posted_version === row.version) { skipped.push({ docNo: row.doc_no, message: 'Đã định khoản (dùng Định khoản lại nếu cần)' }); continue; }
      const parsed = ingestDocumentSchema.safeParse(row.payload);
      if (!parsed.success) { skipped.push({ docNo: row.doc_no, message: 'Phiếu lập trong phần mềm kế toán (thu chi, phiếu kế toán…): sửa và ghi ở chính phiếu' }); continue; }
      try {
        const res = await db.transaction().execute(async (trx) => {
          await assertDateRules(trx, auth, 'lập', [row.doc_date]);
          return postDocumentIn(trx, auth, { ...parsed.data, version: row.version }, { post: true, force: true });
        });
        if ('kept' in res && res.kept && !res.entryIds?.length && !res.reversed && !res.updated) unchanged++;
        else posted++;
      } catch (e) {
        const msg = e instanceof AppError ? describe(e) : (e as Error).message;
        if (e instanceof AppError && e.code !== 'VALIDATION_ERROR' && e.code !== 'CONFLICT') await recordFailure(auth, { ...parsed.data, version: row.version }, e);
        errors.push({ docNo: row.doc_no, message: msg });
      }
    }
    return { posted, unchanged, skipped, errors };
  },

  /**
   * Xem trước định khoản (ACC14): chạy đúng quy trình định khoản của chứng từ (nội dung mới nhất, cấu hình hiện tại)
   * trong một giao dịch rồi HUỶ giao dịch — không ghi gì, không cấp số bút toán. Trả về các bút toán sẽ ghi (kèm số
   * bút toán đang có hiệu lực sẽ bị đảo), dòng hàng vào / ra kho, có lên sổ hoá đơn không; lỗi cấu hình thì trả lỗi.
   */
  async preview(auth: AuthContext, id: string) {
    const row = await documentRepository.findById(db, auth.tenantId, id);
    if (!row) throw Errors.notFound('chứng từ');
    const parsed = ingestDocumentSchema.safeParse(row.payload);
    if (!parsed.success) throw Errors.validation('Phiếu lập trong phần mềm kế toán (thu chi, phiếu kế toán…) ghi sổ ngay ở chính phiếu, không xem trước ở đây');
    const willReverse = Number((await db.selectFrom('ledger_entries').select((eb) => eb.fn.countAll<string>().as('n'))
      .where('tenant_id', '=', auth.tenantId).where('event_id', '=', id).where('status', '=', 'posted').where('is_reversal', '=', false).executeTakeFirstOrThrow()).n);
    if (row.cancel_requested_at) {
      const moves = await db.selectFrom('inventory_movements').select((eb) => eb.fn.countAll<string>().as('n')).where('event_id', '=', id).executeTakeFirstOrThrow();
      const invoice = await db.selectFrom('tax_invoices').select(['invoice_no', 'invoice_serial', 'invoice_date']).where('event_id', '=', id).executeTakeFirst();
      return {
        ok: true, cancel: true, cancelReason: row.cancel_reason, version: row.version, postedVersion: row.posted_version, willReverse, willKeep: 0,
        removeMovements: Number(moves.n), entries: [], movements: [],
        invoice: invoice ? { no: invoice.invoice_no, serial: invoice.invoice_serial, date: invoice.invoice_date } : null,
      };
    }
    class Rollback extends Error { constructor(readonly data: unknown) { super('rollback'); } }
    try {
      await db.transaction().execute(async (trx) => {
        const res = await postDocumentIn(trx, auth, { ...parsed.data, version: row.version }, { post: true, force: true });
        const ids = res.entryIds ?? [];
        const entries = ids.length ? await trx.selectFrom('ledger_entries as e').innerJoin('branches as b', 'b.id', 'e.branch_id')
          .select(['e.id', 'e.posting_date', 'e.description', 'e.total', 'e.doc_type', 'e.doc_no', 'b.code as branch_code']).where('e.id', 'in', ids).orderBy('e.id').execute() : [];
        const lines = ids.length ? await trx.selectFrom('ledger_lines as l')
          .innerJoin('accounts as a', (j) => j.onRef('a.tenant_id', '=', 'l.tenant_id').onRef('a.code', '=', 'l.account_code'))
          .leftJoin('partners as p', 'p.id', 'l.partner_id')
          .select(['l.entry_id', 'l.line_no', 'l.pair_no', 'l.account_code', 'a.name as account_name', 'l.debit', 'l.credit', 'l.part', 'l.tax_code', 'l.description', 'l.product_sku', 'p.code as partner_code', 'p.name as partner_name', 'l.dims'])
          .where('l.entry_id', 'in', ids).orderBy('l.entry_id').orderBy('l.line_no').execute() : [];
        const moves = await trx.selectFrom('inventory_movements as m').innerJoin('branches as b', 'b.id', 'm.branch_id')
          .select(['b.code as branch_code', 'm.kind', 'm.sku', 'm.name', 'm.qty', 'm.amount']).where('m.event_id', '=', id).orderBy('m.line_no').execute();
        const invoice = await trx.selectFrom('tax_invoices').select(['invoice_no', 'invoice_serial', 'invoice_date']).where('event_id', '=', id).executeTakeFirst();
        throw new Rollback({
          ok: true, version: row.version, postedVersion: row.posted_version, willReverse: res.reversed ?? 0, willKeep: res.kept ?? 0,
          entries: entries.map((e) => ({
            branchCode: e.branch_code, postingDate: e.posting_date, description: e.description, total: toNumber(e.total), docType: e.doc_type, docNo: e.doc_no,
            lines: lines.filter((l) => String(l.entry_id) === String(e.id)).map((l) => ({
              pairNo: l.pair_no, accountCode: l.account_code, accountName: l.account_name, debit: toNumber(l.debit), credit: toNumber(l.credit),
              part: l.part, taxCode: l.tax_code, description: l.description, sku: l.product_sku, partnerCode: l.partner_code, partnerName: l.partner_name, dims: l.dims,
            })),
          })),
          movements: moves.map((m) => ({ branchCode: m.branch_code, kind: m.kind, sku: m.sku, name: m.name, qty: toNumber(m.qty), amount: m.amount === null ? null : toNumber(m.amount) })),
          invoice: invoice ? { no: invoice.invoice_no, serial: invoice.invoice_serial, date: invoice.invoice_date } : null,
        });
      });
    } catch (e) {
      if (e instanceof Rollback) return e.data;
      if (e instanceof AppError && e.code !== 'VALIDATION_ERROR') return { ok: false, version: row.version, postedVersion: row.posted_version, willReverse, error: describe(e) };
      throw e;
    }
    throw Errors.posting('Không xem trước được');
  },
};
