/** Nợ đến hạn, quá hạn. */
import { sql } from 'kysely';
import { scheduleStatus } from '@ketoan/contracts/purchasing';
import { toNumber, type Db } from '../../db/client.js';
import { noDueDate, type StoredDoc } from './store.js';

/**
 * Khoản phải trả NCC còn mở theo HẠN, cùng cách tính với Công nợ đến hạn (MH05): phiếu nhập có lịch trả nhiều đợt thì xét
 * TỪNG ĐỢT (tiền đã trả trừ dần từ đợt sớm nhất), không lấy hạn của cả hoá đơn; phiếu "công nợ cố định" không có hạn
 * (dueDate null — không bao giờ quá hạn), số dư đầu kỳ không khai hạn cũng vậy. Không truyền partnerCode = mọi NCC.
 */
export async function openDueOf(trx: Db, tenantId: string, docs: StoredDoc[], asOf: string, partnerCode?: string): Promise<{ partnerCode: string; docNo: string; dueDate: string | null; remaining: number }[]> {
  let q = trx.selectFrom('debt_items as i').innerJoin('partners as p', 'p.id', 'i.partner_id').leftJoin('accounting_events as e', 'e.id', 'i.event_id')
    .select(['p.code', 'i.event_id', 'i.doc_no', 'i.due_date', 'i.amount', 'i.settled_amount', 'e.doc_type', sql<string | null>`e.payload->>'dueDate'`.as('explicit_due')])
    .where('i.tenant_id', '=', tenantId).where('i.side', '=', 'credit').where('i.account_code', 'like', '331%').where(sql<boolean>`i.amount > i.settled_amount`);
  if (partnerCode) q = q.where('p.code', '=', partnerCode);
  const items = await q.execute();
  const byEvent = new Map<string, StoredDoc>();
  for (const d of docs) for (const l of d.links) byEvent.set(l.eventId, d);
  const out: { partnerCode: string; docNo: string; dueDate: string | null; remaining: number }[] = [];
  for (const i of items) {
    const amount = toNumber(i.amount), paid = toNumber(i.settled_amount);
    const d = byEvent.get(String(i.event_id));
    // Số dư đầu kỳ không khai hạn: không có hạn (không bao giờ quá hạn), giống phiếu "công nợ cố định".
    const openingNoDue = !d && i.doc_type === 'opening' && !/^\d{4}-\d{2}-\d{2}$/.test(i.explicit_due ?? '');
    if (openingNoDue || (d?.kind === 'receipt' && noDueDate(d))) out.push({ partnerCode: i.code, docNo: i.doc_no, dueDate: null, remaining: amount - paid });
    else if (d?.schedule?.length && d.kind === 'receipt') {
      for (const s of scheduleStatus(d.schedule, paid, asOf)) if (s.remaining > 0) out.push({ partnerCode: i.code, docNo: i.doc_no, dueDate: s.dueDate, remaining: s.remaining });
    } else out.push({ partnerCode: i.code, docNo: i.doc_no, dueDate: String(i.due_date).slice(0, 10), remaining: amount - paid });
  }
  return out;
}

/** Khoản nợ NCC quá hạn tính tới ngày asOf (hạn < asOf), cũ nhất trước. */
export async function overdueOf(trx: Db, tenantId: string, partnerCode: string, docs: StoredDoc[], asOf: string): Promise<{ docNo: string; dueDate: string; remaining: number }[]> {
  return (await openDueOf(trx, tenantId, docs, asOf, partnerCode)).filter((x): x is typeof x & { dueDate: string } => x.dueDate !== null && x.dueDate < asOf)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}
