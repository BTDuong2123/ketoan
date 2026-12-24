/** Đọc chứng từ. */
import { listSignatures } from '../signatures/signature.routes.js';
import { dateRuleViolation, readDataLock } from '../../core/date-rules.js';
import { ingestDocumentSchema } from '@ketoan/contracts';
import { db, toNumber } from '../../db/client.js';
import { Errors } from '../../core/errors.js';
import { assertCanModify, type AuthContext } from '../../core/auth.js';
import { documentRepository, type DocumentListFilter } from './document.repository.js';
import { confirmationMatches, loadReceiptConfirmation } from './receipt-confirmation.js';
import { sql } from 'kysely';

/** Tên người làm (user:<id> → họ tên, apikey:<id> → tên khoá API). */
async function actorNames(tenantId: string, actors: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const ids = (kind: string) => actors.filter((a) => a.startsWith(`${kind}:`)).map((a) => a.slice(kind.length + 1)).filter((x) => /^\d+$/.test(x));
  const users = ids('user');
  const keys = ids('apikey');
  if (users.length) for (const u of await db.selectFrom('users').select(['id', 'full_name']).where('tenant_id', '=', tenantId).where('id', 'in', users).execute()) out.set(`user:${u.id}`, u.full_name);
  if (keys.length) for (const k of await db.selectFrom('api_keys').select(['id', 'name']).where('tenant_id', '=', tenantId).where('id', 'in', keys).execute()) out.set(`apikey:${k.id}`, k.name);
  return out;
}

/** Đọc chứng từ, nhật ký định khoản. */
export const documentQueries = {
  /** Nhật ký định khoản: của một chứng từ (eventId) hoặc theo khoảng ngày, loại chứng từ, hành động, chi nhánh. */
  async postingLog(auth: AuthContext, q: { eventId?: string; from?: string; to?: string; docType?: string; action?: string; branchCodes?: string[]; limit?: number }) {
    let query = db.selectFrom('posting_log as g')
      .innerJoin('accounting_events as d', 'd.id', 'g.event_id')
      .innerJoin('branches as b', 'b.id', 'd.branch_id')
      .select(['g.id', 'g.event_id', 'g.doc_type', 'g.doc_no', 'g.version', 'g.action', 'g.entry_ids', 'g.reversed', 'g.total', 'g.message', 'g.actor', 'g.created_at', 'b.code as branch_code', 'd.status as doc_status', 'd.version as doc_version'])
      .where('g.tenant_id', '=', auth.tenantId);
    if (q.eventId) query = query.where('g.event_id', '=', q.eventId);
    if (q.from) query = query.where('g.created_at', '>=', new Date(`${q.from}T00:00:00+07:00`));
    if (q.to) query = query.where('g.created_at', '<', new Date(new Date(`${q.to}T00:00:00+07:00`).getTime() + 86_400_000));
    if (q.docType) query = query.where('g.doc_type', '=', q.docType);
    if (q.action) query = query.where('g.action', '=', q.action as 'post');
    if (q.branchCodes?.length) query = query.where('b.code', 'in', q.branchCodes);
    const rows = await query.orderBy('g.created_at', 'desc').orderBy('g.id', 'desc').limit(Math.min(q.limit ?? 5000, 20000)).execute();
    const actors = await actorNames(auth.tenantId, [...new Set(rows.map((r) => r.actor))]);
    const entryNos = new Map<string, string>();
    const allIds = [...new Set(rows.flatMap((r) => r.entry_ids))];
    for (let i = 0; i < allIds.length; i += 1000) {
      for (const e of await db.selectFrom('ledger_entries').select(['id', 'entry_no']).where('id', 'in', allIds.slice(i, i + 1000)).execute()) entryNos.set(String(e.id), e.entry_no);
    }
    return rows.map((r) => ({
      id: r.id, eventId: r.event_id, docType: r.doc_type, docNo: r.doc_no, version: r.version, action: r.action, branchCode: r.branch_code,
      entryNos: r.entry_ids.map((x) => entryNos.get(String(x)) ?? String(x)), reversed: r.reversed, total: r.total === null ? null : toNumber(r.total),
      message: r.message, actor: r.actor, actorName: actors.get(r.actor) ?? r.actor, createdAt: r.created_at, docStatus: r.doc_status, docVersion: r.doc_version,
    }));
  },

  list(auth: AuthContext, f: DocumentListFilter) {
    return documentRepository.list(db, auth.tenantId, f);
  },

  /** Chi tiết chứng từ: nội dung gốc + các bút toán (kể cả bút toán đã đảo). */
  async get(auth: AuthContext, id: string) {
    const row = await documentRepository.findById(db, auth.tenantId, id);
    if (!row) throw Errors.notFound('chứng từ');
    const entries = await db
      .selectFrom('ledger_entries as e')
      .select(['e.id', 'e.entry_no', 'e.posting_date', 'e.status', 'e.reverses_entry_id', 'e.description', 'e.total', 'e.event_version'])
      .where('e.tenant_id', '=', auth.tenantId)
      .where('e.event_id', '=', id)
      .orderBy('e.created_at')
      .execute();
    const lines = entries.length
      ? await db
          .selectFrom('ledger_lines as l')
          .innerJoin('accounts as a', (j) => j.onRef('a.tenant_id', '=', 'l.tenant_id').onRef('a.code', '=', 'l.account_code'))
          .select(['l.entry_id', 'l.line_no', 'l.pair_no', 'l.account_code', 'a.name as account_name', 'l.debit', 'l.credit', 'l.part', 'l.tax_code', 'l.description', 'l.product_sku'])
          .where('l.entry_id', 'in', entries.map((e) => e.id))
          .orderBy('l.entry_id')
          .orderBy('l.line_no')
          .execute()
      : [];
    const branch = await db.selectFrom('branches').select(['code', 'name']).where('id', '=', row.branch_id).executeTakeFirst();
    const [kind, actorId] = (row.created_by ?? '').split(':');
    const createdByName = kind === 'user' && actorId
      ? (await db.selectFrom('users').select('full_name').where('tenant_id', '=', auth.tenantId).where('id', '=', actorId).executeTakeFirst())?.full_name
      : kind === 'apikey' && actorId
        ? (await db.selectFrom('api_keys').select('name').where('tenant_id', '=', auth.tenantId).where('id', '=', actorId).executeTakeFirst())?.name
        : undefined;
    let canModify = true;
    try { assertCanModify(auth, row, 'sửa'); } catch { canModify = false; }
    let modifyBlockedReason: string | null = null;
    if (canModify && auth.kind === 'user') {
      const t = await db.selectFrom('tenants').select('settings').where('id', '=', auth.tenantId).executeTakeFirstOrThrow();
      modifyBlockedReason = dateRuleViolation(readDataLock(t.settings), auth, 'sửa', [row.doc_date]);
      if (modifyBlockedReason) canModify = false;
    }
    // Phiếu trả hàng: kèm số chứng từ của phiếu gốc (khoá phiếu gốc chỉ mang mã nội bộ của hệ thống bán hàng).
    const p = row.payload as Record<string, unknown>;
    const originalKey = typeof p?.originalDocKey === 'string' ? p.originalDocKey : null;
    const originalDocNo = originalKey && !p.originalDocNo
      ? (await db.selectFrom('accounting_events').select('doc_no').where('tenant_id', '=', auth.tenantId).where('doc_key', '=', originalKey).executeTakeFirst())?.doc_no
      : undefined;
    // Phiếu bán / hoàn: các phiếu thanh toán khách hàng trỏ về phiếu này (invoiceDocKey) và phần đối trừ đổi trả (offsets).
    let linkedPayments: { id: string; docNo: string; docDate: string; methodCode: string; amount: number; direction: string; status: string }[] = [];
    let offsets: { docKey: string; docNo: string | null; amount: number; id?: string; docDate?: string; status?: string }[] = [];
    // Phiếu hoàn: các phiếu bán đổi trả đã đối trừ vào phiếu hoàn này (offsets của phiếu bán trỏ về).
    let offsetBy: { id: string; docNo: string; docDate: string; amount: number; status: string }[] = [];
    // Phiếu thanh toán: các hoá đơn mà phiếu này thanh toán (invoiceDocKey từng dòng).
    let linkedInvoices: { id: string | null; docKey: string; docNo: string | null; docDate: string | null; docType: string | null; invoiceNo: string | null; total: number | null; status: string | null; amount: number }[] = [];
    if (row.doc_type === 'sale' || row.doc_type === 'sale_return') {
      const pays = await sql<{ id: string; doc_no: string; doc_date: string; method: string | null; amount: string | null; direction: string | null; status: string }>`
        SELECT pay.id, pay.doc_no, pay.doc_date::text AS doc_date, pay.payload->>'methodCode' AS method, l.j->>'amount' AS amount,
               pay.payload->>'direction' AS direction, pay.status
          FROM accounting_events pay
          CROSS JOIN LATERAL jsonb_array_elements(COALESCE(pay.payload->'lines', '[]'::jsonb)) AS l(j)
         WHERE pay.tenant_id = ${auth.tenantId} AND pay.doc_type = 'customer_payment' AND pay.status <> 'cancelled'
           AND l.j->>'invoiceDocKey' = ${row.doc_key}
         ORDER BY pay.doc_date, pay.id`.execute(db);
      linkedPayments = pays.rows.map((x) => ({ id: String(x.id), docNo: x.doc_no, docDate: x.doc_date, methodCode: x.method ?? '', amount: toNumber(x.amount ?? 0), direction: x.direction ?? 'in', status: x.status }));
      const raw = ((p?.offsets as { docKey?: string; amount?: number }[] | undefined) ?? []).filter((o) => o.docKey);
      if (raw.length) {
        const found = new Map((await db.selectFrom('accounting_events').select(['id', 'doc_key', 'doc_no', 'doc_date', 'status']).where('tenant_id', '=', auth.tenantId).where('doc_key', 'in', raw.map((o) => o.docKey!)).execute()).map((x) => [x.doc_key, x]));
        offsets = raw.map((o) => {
          const f = found.get(o.docKey!);
          return { docKey: o.docKey!, docNo: f?.doc_no ?? null, amount: Number(o.amount ?? 0), id: f ? String(f.id) : undefined, docDate: f ? String(f.doc_date).slice(0, 10) : undefined, status: f?.status };
        });
      }
      if (row.doc_type === 'sale_return') {
        const by = await sql<{ id: string; doc_no: string; doc_date: string; amount: string | null; status: string }>`
          SELECT s.id, s.doc_no, s.doc_date::text AS doc_date, o.j->>'amount' AS amount, s.status
            FROM accounting_events s
            CROSS JOIN LATERAL jsonb_array_elements(COALESCE(s.payload->'offsets', '[]'::jsonb)) AS o(j)
           WHERE s.tenant_id = ${auth.tenantId} AND s.doc_type = 'sale' AND s.status <> 'cancelled' AND o.j->>'docKey' = ${row.doc_key}
           ORDER BY s.doc_date, s.id`.execute(db);
        offsetBy = by.rows.map((x) => ({ id: String(x.id), docNo: x.doc_no, docDate: x.doc_date, amount: toNumber(x.amount ?? 0), status: x.status }));
      }
    }
    if (row.doc_type === 'customer_payment' || row.doc_type === 'supplier_payment') {
      const lines = ((p?.lines as { invoiceDocKey?: string; amount?: number }[] | undefined) ?? []).filter((l) => l.invoiceDocKey);
      if (lines.length) {
        const inv = new Map((await db.selectFrom('accounting_events').select(['id', 'doc_key', 'doc_no', 'doc_date', 'doc_type', 'invoice_no', 'total', 'status'])
          .where('tenant_id', '=', auth.tenantId).where('doc_key', 'in', lines.map((l) => l.invoiceDocKey!)).execute()).map((x) => [x.doc_key, x]));
        linkedInvoices = lines.map((l) => {
          const f = inv.get(l.invoiceDocKey!);
          return {
            id: f ? String(f.id) : null, docKey: l.invoiceDocKey!, docNo: f?.doc_no ?? null, docDate: f ? String(f.doc_date).slice(0, 10) : null, docType: f?.doc_type ?? null,
            invoiceNo: f?.invoice_no ?? null, total: f ? toNumber(f.total) : null, status: f?.status ?? null, amount: Number(l.amount ?? 0),
          };
        });
      }
    }
    // Phiếu chuyển tiền: kế toán đã xác nhận nhận tiền chưa, xác nhận còn khớp nội dung mới nhất không.
    let receiptConfirmation: (Awaited<ReturnType<typeof loadReceiptConfirmation>> & { valid: boolean }) | null = null;
    if (row.doc_type === 'cash_transfer') {
      const c = await loadReceiptConfirmation(db, row.id);
      const parsed = ingestDocumentSchema.safeParse(row.payload);
      if (c) receiptConfirmation = { ...c, valid: parsed.success && confirmationMatches(parsed.data, c) };
    }
    return {
      receiptConfirmation,
      linkedPayments,
      offsets,
      offsetBy,
      linkedInvoices,
      createdBy: row.created_by,
      createdByName: createdByName ?? null,
      canModify,
      modifyBlockedReason,
      signatures: await listSignatures(db, auth.tenantId, row.id, row.version),
      id: row.id,
      docKey: row.doc_key,
      sourceSystem: row.source_system,
      version: row.version,
      docType: row.doc_type,
      docNo: row.doc_no,
      docDate: row.doc_date,
      invoiceNo: row.invoice_no,
      total: toNumber(row.total),
      status: row.status,
      postedVersion: row.posted_version,
      errorMessage: row.error_message,
      cancelRequestedAt: row.cancel_requested_at,
      cancelReason: row.cancel_reason,
      branch,
      payload: originalDocNo ? { ...p, originalDocNo } : row.payload,
      receivedAt: row.received_at,
      postedAt: row.posted_at,
      entries: entries.map((e) => ({
        id: e.id,
        entryNo: e.entry_no,
        postingDate: e.posting_date,
        status: e.status,
        isReversal: Boolean(e.reverses_entry_id),
        description: e.description,
        total: toNumber(e.total),
        sourceVersion: e.event_version,
        lines: lines
          .filter((l) => l.entry_id === e.id)
          .map((l) => ({ lineNo: l.line_no, pairNo: l.pair_no, accountCode: l.account_code, accountName: l.account_name, debit: toNumber(l.debit), credit: toNumber(l.credit), part: l.part, taxCode: l.tax_code, description: l.description, productSku: l.product_sku })),
      })),
    };
  },
};
