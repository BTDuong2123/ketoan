/** Biến động tài sản. */
import { sql } from 'kysely';
import { db, toNumber } from '../../db/client.js';
import { Errors } from '../../core/errors.js';
import { writeAudit } from '../../core/audit.js';
import type { AuthContext } from '../../core/auth.js';
import { EVENT_LABEL, AUDIT_RESULT, type EventInput } from './asset-types.js';

/** Biến động tài sản: điều chuyển, đánh giá lại, ghi giảm, kiểm kê. */
export const assetEvents = {
  /* ---------------- Sự kiện: đánh giá lại, điều chuyển, kiểm kê ---------------- */
  async listEvents(auth: AuthContext, q: { kind?: string; assetCode?: string; from?: string; to?: string }) {
    const rows = await sql<{ id: string; kind: string; event_date: string; doc_no: string; payload: Record<string, unknown>; note: string; created_by: string; code: string; name: string; asset_kind: string; branch_code: string }>`
      SELECT e.id, e.kind, e.event_date::text, e.doc_no, e.payload, e.note, e.created_by, a.code, a.name, a.kind AS asset_kind, b.code AS branch_code
        FROM asset_events e JOIN assets a ON a.id = e.asset_id JOIN branches b ON b.id = a.branch_id
       WHERE e.tenant_id = ${auth.tenantId}
         ${q.kind ? sql`AND e.kind = ${q.kind}` : sql``}
         ${q.assetCode ? sql`AND a.code = ${q.assetCode}` : sql``}
         ${q.from ? sql`AND e.event_date >= ${q.from}::date` : sql``}
         ${q.to ? sql`AND e.event_date <= ${q.to}::date` : sql``}
       ORDER BY e.event_date DESC, e.id DESC`.execute(db);
    return rows.rows.map((r) => ({
      id: r.id, kind: r.kind, kindLabel: EVENT_LABEL[r.kind] ?? r.kind, date: r.event_date, docNo: r.doc_no, note: r.note, createdBy: r.created_by,
      assetCode: r.code, assetName: r.name, assetKind: r.asset_kind, branchCode: r.branch_code, ...r.payload,
      resultLabel: r.kind === 'audit' ? AUDIT_RESULT[String(r.payload.result)] ?? '' : undefined,
    }));
  },

  async addEvent(auth: AuthContext, code: string, input: EventInput) {
    return db.transaction().execute(async (trx) => {
      const a = await trx.selectFrom('assets').selectAll().where('tenant_id', '=', auth.tenantId).where('code', '=', code).executeTakeFirst();
      if (!a) throw Errors.notFound(`tài sản ${code}`);
      if (input.date < String(a.start_date) && input.kind !== 'audit') throw Errors.validation('Ngày sự kiện trước ngày bắt đầu sử dụng tài sản');
      if (a.status === 'disposed' && a.disposed_date && input.date >= String(a.disposed_date)) throw Errors.validation('Tài sản đã ghi giảm trước ngày này');
      let payload: Record<string, unknown> = {};
      if (input.kind === 'revaluation') {
        if (!input.costDelta && !input.accumulatedDelta && !input.depreciableDelta && !input.remainingMonths && !input.monthlyAmount) throw Errors.validation('Đánh giá lại phải có ít nhất một thay đổi');
        payload = { costDelta: input.costDelta ?? 0, depreciableDelta: input.depreciableDelta ?? input.costDelta ?? 0, accumulatedDelta: input.accumulatedDelta ?? 0, remainingMonths: input.remainingMonths ?? null, monthlyAmount: input.monthlyAmount ?? null };
      } else if (input.kind === 'transfer') {
        const to = input.toBranchCode ? await trx.selectFrom('branches').select(['id', 'code']).where('tenant_id', '=', auth.tenantId).where('code', '=', input.toBranchCode).executeTakeFirst() : null;
        if (!to) throw Errors.validation(`Chi nhánh nhận ${input.toBranchCode ?? ''} không có trong danh mục`);
        if (to.id === a.branch_id) throw Errors.validation('Chi nhánh nhận trùng chi nhánh đang dùng');
        const later = await trx.selectFrom('asset_events').select('id').where('asset_id', '=', a.id).where('kind', '=', 'transfer').where('event_date', '>', input.date).executeTakeFirst();
        if (later) throw Errors.validation('Đã có lần điều chuyển sau ngày này');
        const from = await trx.selectFrom('branches').select('code').where('id', '=', a.branch_id).executeTakeFirstOrThrow();
        payload = { fromBranchId: a.branch_id, fromBranchCode: from.code, toBranchId: to.id, toBranchCode: to.code };
        await trx.updateTable('assets').set({ branch_id: to.id, updated_at: new Date() }).where('id', '=', a.id).execute();
      } else {
        if (!input.result || !AUDIT_RESULT[input.result]) throw Errors.validation('Kiểm kê phải có kết quả');
        payload = { result: input.result, actualQuantity: input.actualQuantity ?? null, bookQuantity: toNumber(a.quantity) };
      }
      const r = await trx.insertInto('asset_events').values({ tenant_id: auth.tenantId, asset_id: a.id, kind: input.kind, event_date: input.date, doc_no: input.docNo ?? '', payload: JSON.stringify(payload), note: input.note ?? '', created_by: auth.actor }).returning('id').executeTakeFirstOrThrow();
      await writeAudit(trx, { tenantId: auth.tenantId, actor: auth.actor, action: `asset.${input.kind}`, objectType: 'asset', objectId: code, after: { ...input, payload } });
      return { id: r.id };
    });
  },

  async removeEvent(auth: AuthContext, id: string) {
    return db.transaction().execute(async (trx) => {
      const e = await trx.selectFrom('asset_events').selectAll().where('tenant_id', '=', auth.tenantId).where('id', '=', id).executeTakeFirst();
      if (!e) throw Errors.notFound('sự kiện tài sản');
      if (e.kind === 'transfer') {
        const later = await trx.selectFrom('asset_events').select('id').where('asset_id', '=', e.asset_id).where('kind', '=', 'transfer').where('event_date', '>=', String(e.event_date)).where('id', '<>', e.id).executeTakeFirst();
        if (later) throw Errors.validation('Chỉ xoá được lần điều chuyển gần nhất');
        for (const p of (e.payload.postings ?? []) as { docKey: string; docNo: string }[]) {
          const d = await trx.selectFrom('accounting_events').select('status').where('tenant_id', '=', auth.tenantId).where('doc_key', '=', p.docKey).executeTakeFirst();
          if (d?.status === 'posted') throw Errors.conflict(`Lần điều chuyển đã hạch toán ở phiếu ${p.docNo}: huỷ phiếu trước rồi mới xoá`);
        }
        await trx.updateTable('assets').set({ branch_id: String(e.payload.fromBranchId), updated_at: new Date() }).where('id', '=', e.asset_id).execute();
      }
      await trx.deleteFrom('asset_events').where('id', '=', e.id).execute();
      await writeAudit(trx, { tenantId: auth.tenantId, actor: auth.actor, action: 'asset.event.delete', objectType: 'asset_event', objectId: id, before: e });
      return { id };
    });
  },
};
