/** Số liệu cần khi phân tích phiếu mua: công nợ, đơn mở, lịch sử giá. */
import { sql } from 'kysely';
import { brandShare, computeDoc, docBrand, type Accounts, type PDoc, type Policy, type PriceRow, type Product } from '@ketoan/contracts/purchasing';
import { toNumber, type Db } from '../../db/client.js';
import { listPolicies, receiptsWithSku, type StoredDoc } from './store.js';
import { type PurchaseSettings, loadSettings, resolveAccounts } from './settings.js';

/**
 * Nhãn hàng chỉ khai ở danh mục mặt hàng: ghi nhãn của mặt hàng vào từng dòng, nhãn phiếu = nhãn chiếm giá trị lớn nhất.
 * Phiếu không có dòng hàng (thưởng / chi phí theo nhãn) giữ nhãn gửi lên (lấy từ chính sách).
 */
export async function withBrands<T extends Pick<PDoc, 'lines' | 'brandCode'>>(trx: Db, tenantId: string, doc: T): Promise<T> {
  const skus = [...new Set(doc.lines.map((l) => l.sku).filter(Boolean))];
  if (!skus.length) return doc;
  const rows = await trx.selectFrom('products').select(['sku', 'brand_code']).where('tenant_id', '=', tenantId).where('sku', 'in', skus).execute();
  const map = new Map(rows.map((r) => [r.sku, r.brand_code ?? undefined]));
  const lines = doc.lines.map((l) => { const b = map.has(l.sku) ? map.get(l.sku) : l.brandCode; const { brandCode: _b, ...rest } = l; return b ? { ...rest, brandCode: b } : rest; });
  return { ...doc, lines, brandCode: docBrand(lines) ?? (lines.some((l) => l.lineType === 'buy') ? undefined : doc.brandCode) };
}

export async function loadProducts(trx: Db, tenantId: string, skus: string[]): Promise<Product[]> {
  if (!skus.length) return [];
  const rows = await trx.selectFrom('products').select(['sku', 'name', 'unit', 'brand_code', 'group_code', 'tax_in_code']).where('tenant_id', '=', tenantId).where('sku', 'in', [...new Set(skus)]).execute();
  return rows.map((r) => ({ sku: r.sku, name: r.name, unit: r.unit, brandCode: r.brand_code ?? '', groupCode: r.group_code ?? undefined, taxCode: r.tax_in_code ?? 'V08' }));
}

export const evKeys = (d: StoredDoc) => d.links.map((l) => l.eventId).filter(Boolean);

/** Nợ phải trả NCC trên 331* tới ngày asOf (theo sổ), trừ các chứng từ kế toán của phiếu đang xét. */
export async function apBalance(trx: Db, tenantId: string, partnerCode: string, asOf: string, excludeEvents: string[] = []): Promise<number> {
  let q = trx.selectFrom('debt_items as i').innerJoin('partners as p', 'p.id', 'i.partner_id')
    .select(sql<string>`COALESCE(SUM(CASE WHEN i.side = 'credit' THEN i.amount ELSE -i.amount END), 0)`.as('bal'))
    .where('i.tenant_id', '=', tenantId).where('p.code', '=', partnerCode).where('i.account_code', 'like', '331%').where('i.doc_date', '<=', asOf);
  if (excludeEvents.length) q = q.where('i.event_id', 'not in', excludeEvents);
  return toNumber((await q.executeTakeFirst())?.bal ?? 0);
}

/** Nợ chưa trả theo nhãn: mỗi phiếu góp phần chưa trả × tỉ trọng của nhãn trong phiếu (phiếu nhiều nhãn chia đúng phần). */
export async function openOfBrand(trx: Db, tenantId: string, docs: StoredDoc[], brand: string): Promise<number> {
  const ds = docs.map((d) => ({ d, share: brandShare(d, brand) })).filter((x) => x.share > 0 && evKeys(x.d).length);
  if (!ds.length) return 0;
  const ids = ds.flatMap((x) => evKeys(x.d));
  const rows = await trx.selectFrom('debt_items').select(['event_id', sql<string>`SUM(CASE WHEN side = 'credit' THEN amount - settled_amount ELSE -(amount - settled_amount) END)`.as('open')])
    .where('tenant_id', '=', tenantId).where('event_id', 'in', ids).where('account_code', 'like', '331%').groupBy('event_id').execute();
  const byEv = new Map(rows.map((r) => [String(r.event_id), toNumber(r.open)]));
  return Math.round(ds.reduce((s, x) => s + evKeys(x.d).reduce((a, e) => a + (byEv.get(e) ?? 0), 0) * x.share, 0));
}

/** Phần chưa trả của các khoản công nợ (ghi Có) sinh từ các chứng từ kế toán cho trước. */
export async function openOf(trx: Db, tenantId: string, eventIds: string[]): Promise<number> {
  if (!eventIds.length) return 0;
  const r = await trx.selectFrom('debt_items').select(sql<string>`COALESCE(SUM(CASE WHEN side = 'credit' THEN amount - settled_amount ELSE -(amount - settled_amount) END), 0)`.as('open'))
    .where('tenant_id', '=', tenantId).where('event_id', 'in', eventIds).where('account_code', 'like', '331%').executeTakeFirst();
  return toNumber(r?.open ?? 0);
}

/** Đang chờ: phiếu chờ duyệt (nhập, đặt) + đơn đặt đã duyệt chưa có phiếu nhập đã duyệt. */
/** Phiếu nhập mua ngoài đơn: phiếu nhập có hàng mua mà không gắn đơn đặt nào. */
export function isOutsideOrder(doc: PDoc, refOrder?: unknown): boolean {
  return doc.kind === 'receipt' && !refOrder && doc.lines.some((l) => l.lineType === 'buy');
}

export function pendingOf(docs: StoredDoc[], filter: (d: StoredDoc) => boolean, asOf: string, self?: { id: string; refIds?: string[] }, weight: (d: StoredDoc) => number = () => 1): number {
  // Đơn đặt đã có phiếu nhập (đã duyệt hoặc đang chờ duyệt) hay chính phiếu đang xét lập từ đơn đó: tiền đã nằm ở phiếu nhập — không
  // tính thêm lần nữa (không thì phiếu nhập lập từ đơn bị cộng trùng: đơn + phiếu → báo vượt hạn mức sai).
  const received = new Set([...docs.filter((d) => d.kind === 'receipt' && (d.status === 'approved' || d.status === 'pending_approval')).flatMap((d) => d.refIds ?? []), ...(self?.refIds ?? [])]);
  return Math.round(docs.filter((d) => filter(d) && d.id !== self?.id && d.docDate <= asOf
    && ((d.status === 'pending_approval' && (d.kind === 'receipt' || d.kind === 'order')) || (d.kind === 'order' && d.status === 'approved' && !received.has(d.id))))
    .reduce((s, d) => s + d.totals.total * weight(d), 0));
}

/** Lịch sử giá mua của mã: phiếu nhập đã duyệt của phân hệ + hàng nhập mua từ nguồn khác (biến động kho), mới nhất trước. */
export async function priceHistory(trx: Db, tenantId: string, sku: string, before: string, excludeId?: string, limit = 5): Promise<(PriceRow & { discountPct?: number })[]> {
  // Phiếu nhập của phân hệ có mã này (chỉ mục GIN) + hàng nhập mua từ nguồn khác (biến động kho không thuộc phân hệ).
  const docs = await receiptsWithSku(trx, tenantId, sku, before, limit + 5);
  const own = docs.filter((d) => d.id !== excludeId).flatMap((d) => {
    const c = computeDoc(d, []);
    return c.lines.filter((l) => l.sku === sku && l.lineType === 'buy' && l.qty > 0).map((l) => ({
      date: d.docDate, partnerCode: d.partnerCode, docNo: d.docNo, unitPrice: l.price, includesVat: d.priceIncludesVat, unit: l.unit, qty: l.qty,
      discountPct: l.gross ? Math.round(((l.lineDiscount + l.orderDiscount) / l.gross) * 10000) / 100 : 0,
    }));
  });
  const q = trx.selectFrom('inventory_movements as m').innerJoin('accounting_events as e', 'e.id', 'm.event_id').leftJoin('partners as p', 'p.id', 'e.partner_id')
    .select(['m.doc_date', 'm.qty', 'm.amount', 'e.doc_no', 'p.code as partner_code'])
    .where('m.tenant_id', '=', tenantId).where('m.sku', '=', sku).where('m.kind', '=', 'purchase').where('m.is_gift', '=', false).where('m.qty', '>', '0').where('m.doc_date', '<=', before)
    .where('e.doc_key', 'not like', 'mh:%').orderBy('m.doc_date', 'desc').limit(limit);
  const other = (await q.execute()).filter((r) => toNumber(r.amount) > 0).map((r) => ({
    date: String(r.doc_date).slice(0, 10), partnerCode: r.partner_code ?? '', docNo: r.doc_no, unitPrice: Math.round(toNumber(r.amount) / toNumber(r.qty)), includesVat: false, qty: toNumber(r.qty),
  }));
  return [...own, ...other].sort((a, b) => b.date.localeCompare(a.date)).slice(0, limit);
}

/** Ứng trước còn chưa đối trừ của các đơn đặt mà phiếu nhập giao theo (khoản ghi Nợ 331 của phiếu ứng trước). */
export async function prepaymentFor(trx: Db, tenantId: string, doc: PDoc, docs: StoredDoc[]): Promise<{ amount: number; eventIds: string[] }> {
  const refs = new Set(doc.refIds ?? []);
  if (!refs.size) return { amount: 0, eventIds: [] };
  const pre = docs.filter((d) => d.kind === 'prepayment' && d.status === 'approved' && (d.refIds ?? []).some((r) => refs.has(r)));
  const eventIds = pre.flatMap(evKeys);
  return { amount: eventIds.length ? -(await openOf(trx, tenantId, eventIds)) : 0, eventIds };
}

export interface Ctx { settings: PurchaseSettings; accounts: Accounts; policies: Policy[]; docs: StoredDoc[] }

/** opts.full: mọi loại chính sách (báo cáo, hồ sơ NCC, đề xuất đặt hàng); mặc định bỏ loại nhân theo mã hàng (tính phiếu). */
export async function loadCtx(trx: Db, tenantId: string, docs: StoredDoc[], opts: { full?: boolean } = {}): Promise<Ctx> {
  const settings = await loadSettings(trx, tenantId);
  return { settings, accounts: await resolveAccounts(trx, tenantId, settings), policies: await listPolicies(trx, tenantId), docs };
}
