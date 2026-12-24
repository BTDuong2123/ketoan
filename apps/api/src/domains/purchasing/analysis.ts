/**
 * PHÂN TÍCH một chứng từ mua hàng bằng SỐ LIỆU THẬT: bộ máy tính dùng chung ('@ketoan/contracts/purchasing') + dữ liệu sổ.
 *   - Nợ NCC hiện tại   = công nợ theo chứng từ trên tài khoản 331* tới ngày phiếu (debt_items: ghi Có − ghi Nợ).
 *   - Đang chờ          = phiếu mua chờ duyệt + đơn đặt đã duyệt chưa nhận hàng.
 *   - Nợ nhãn tại CN    = số dư đầu khai ở cài đặt + phần CHƯA TRẢ của các phiếu nhập đã duyệt của nhãn tại chi nhánh.
 *   - Lịch sử giá       = phiếu nhập của phân hệ + hàng nhập mua từ nguồn khác (biến động kho loại purchase).
 *   - Ứng trước         = phần chưa đối trừ của phiếu ứng trước gắn cùng đơn đặt.
 *   - Tài khoản         = tài khoản thật của đơn vị (cài đặt mua hàng, không khai thì chọn theo hệ thống tài khoản).
 */
import { sql } from 'kysely';
import { brandMix, brandShare, checkDoc, codeSwaps, computeDoc, creditStatus, findPolicy, orderProgress, postingFor, ratioIn, receiptsOfOrder, type OrderLineProgress, type Accounts, type Check, type CreditStatus, type ProductUnit, type SupplierProduct, type DocCalc, type Entry, type PDoc, type PriceRow } from '@ketoan/contracts/purchasing';
import { toNumber, type Db } from '../../db/client.js';
import { FREEZE_KINDS, FREEZE_VERSION, freezeOf, listPolicies, toDoc, type StoredDoc } from './store.js';
import { listSupplierProducts, unitsOf } from './purchase-prices.js';
import { invoiceCheck } from './invoices.js';
import { loadSettings, type PurchaseSettings } from './settings.js';
import { type Ctx, evKeys, apBalance, pendingOf, openOfBrand, isOutsideOrder, prepaymentFor, priceHistory, loadProducts, openOf } from './context.js';
import { overdueOf } from './due.js';

export { loadSettings, saveSettings, resolveAccounts, type PurchaseSettings } from './settings.js';
export { withBrands, loadProducts, apBalance, openOfBrand, openOf, isOutsideOrder, pendingOf, priceHistory, prepaymentFor, loadCtx, type Ctx } from './context.js';
export { openDueOf, overdueOf } from './due.js';
export { ACC } from '@ketoan/contracts/purchasing';

export interface Analysis { prices: SupplierProduct[]; units: Record<string, ProductUnit[]>; calc: DocCalc; checks: Check[]; credit: CreditStatus[]; entries: Entry[]; blocking: Check[]; prepayment: number; refOrder?: StoredDoc; priceHistory: Record<string, (PriceRow & { discountPct?: number })[]>; accounts: Accounts; priceWarnPct: number }

/**
 * Phiếu nhập / trả / đổi ĐÃ DUYỆT chưa chốt (hoặc chốt bản cũ hơn FREEZE_VERSION): chốt chiết khấu tự áp theo chính sách
 * hiện hành. Chỉ chốt khi tính lại ra đúng tổng đã lưu (chính sách chưa đổi từ lúc lập phiếu); lệch thì giữ nguyên (bản chốt cũ
 * nếu có), trả số phiếu để xem tay. Chạy lại an toàn. Gọi từ job cơ sở dữ liệu (db/setup.ts).
 */
export async function freezeApproved(trx: Db): Promise<{ frozen: number; skipped: string[] }> {
  const rows = await trx.selectFrom('purchase_documents').selectAll().where('status', '=', 'approved').where('kind', 'in', [...FREEZE_KINDS])
    .where(sql<boolean>`coalesce(data->'frozen'->>'v', '') <> ${String(FREEZE_VERSION)}`).execute();
  const out = { frozen: 0, skipped: [] as string[] };
  const byTenant = new Map<string, typeof rows>();
  for (const r of rows) byTenant.set(r.tenant_id, [...(byTenant.get(r.tenant_id) ?? []), r]);
  for (const [tenantId, list] of byTenant) {
    const policies = await listPolicies(trx, tenantId);
    const { holidays } = await loadSettings(trx, tenantId);
    for (const r of list) {
      const d = toDoc({ ...r, data: { ...(r.data as Record<string, unknown>), frozen: undefined } });
      if (!d.lines.length) continue;
      const calc = computeDoc(d, policies, { holidays });
      if (Math.abs(calc.payable - d.totals.total) > 1) { out.skipped.push(d.docNo); continue; }
      await trx.updateTable('purchase_documents').set({ data: sql`data || jsonb_build_object('frozen', ${JSON.stringify(freezeOf(d, calc, policies))}::jsonb)` }).where('id', '=', r.id).execute();
      out.frozen++;
    }
  }
  return out;
}

const GOODS = ['order', 'receipt', 'return', 'exchange', 'gift_in', 'gift_out'];

export async function analyze(trx: Db, tenantId: string, doc: PDoc, ctx: Ctx): Promise<Analysis> {
  const { policies, docs, settings, accounts } = ctx;
  const calc = computeDoc(doc, policies, { holidays: settings.holidays });
  const self = docs.find((d) => d.id === doc.id);
  const selfEvents = self ? evKeys(self) : [];
  const credit: CreditStatus[] = [];
  const affectsDebt = doc.kind === 'receipt' || doc.kind === 'order' || (doc.kind === 'exchange' && calc.payable > 0);
  if (affectsDebt && doc.partnerCode) {
    let pp = policies.find((p) => p.kind === 'credit_limit' && p.isActive && p.scope.partnerCode === doc.partnerCode && !p.scope.brandCode);
    const partner = await trx.selectFrom('partners').select(['credit_limit', 'name']).where('tenant_id', '=', tenantId).where('code', '=', doc.partnerCode).executeTakeFirst();
    if (!pp) {
      // Không khai chính sách: dùng hạn mức ở danh mục đối tượng (DM13) nếu có.
      if (partner?.credit_limit && toNumber(partner.credit_limit) > 0) pp = { id: 'dm13', code: 'DM13', kind: 'credit_limit', name: 'Hạn mức ở danh mục đối tượng', scope: { partnerCode: doc.partnerCode }, isActive: true, rule: { limit: toNumber(partner.credit_limit), warnPct: 90 } };
    }
    const cs = creditStatus(pp, await apBalance(trx, tenantId, doc.partnerCode, doc.docDate, selfEvents), pendingOf(docs, (d) => d.partnerCode === doc.partnerCode, doc.docDate, doc), calc.payable);
    if (cs) credit.push({ ...cs, scope: `NCC ${partner?.name || doc.partnerCode}` });
    // Hạn mức toàn nhãn phân bổ chi nhánh: mỗi nhãn có trong phiếu tính theo PHẦN của nhãn (phiếu nhiều nhãn chia đúng phần).
    for (const { brandCode: brand, share } of brandMix(doc)) {
      const bp = findPolicy(policies.filter((p) => !p.scope.partnerCode), 'credit_limit', { date: doc.docDate, brandCode: brand, branchCode: doc.branchCode });
      const lim = (bp?.rule.branches as Record<string, number> | undefined)?.[doc.branchCode];
      if (bp && lim !== undefined) {
        const brandDocs = docs.filter((d) => d.branchCode === doc.branchCode && d.status === 'approved' && d.id !== doc.id && ['receipt', 'return', 'exchange', 'cost'].includes(d.kind));
        const current = (settings.brandOpening[brand]?.[doc.branchCode] ?? 0) + (await openOfBrand(trx, tenantId, brandDocs, brand));
        const pend = pendingOf(docs, (d) => d.branchCode === doc.branchCode, doc.docDate, doc, (d) => brandShare(d, brand));
        const bs = creditStatus(bp, current, pend, Math.round(calc.payable * share), doc.branchCode);
        if (bs) credit.push({ ...bs, scope: `Nhãn ${brand} — chi nhánh ${doc.branchCode}${share < 0.999 ? ` (phần nhãn ${Math.round(share * 100)}% của phiếu)` : ''}` });
      }
    }
  }
  const refOrder = docs.find((d) => d.kind === 'order' && (doc.refIds ?? []).includes(d.id));
  // Đối chiếu đơn đặt ↔ phiếu nhập theo PHẦN CÒN LẠI của đơn (trừ các phiếu nhập khác đã giao theo đơn): giao một phần là
  // bình thường (thông tin, lập phiếu tiếp từ đơn); chỉ cảnh báo khi nhận thừa hoặc lệch đơn giá.
  const orderChecks: Check[] = [];
  // ĐVT của mọi mã trong phiếu + đơn gốc + các phiếu giao theo đơn: mọi so sánh số lượng quy về ĐVT nhỏ nhất.
  const unitSkus = [...new Set([doc, ...(refOrder ? [refOrder, ...receiptsOfOrder(refOrder, docs)] : [])].flatMap((d) => d.lines.map((l) => l.sku)).filter(Boolean))];
  const units = await unitsOf(trx, tenantId, unitSkus);
  // Đúng quy trình mua hàng: khai mã + giá của NCC → đơn đặt (duyệt, giữ hạn mức) → phiếu nhập lập từ đơn.
  // Ngoại lệ được phép: phiếu nhập NGOÀI ĐƠN — bắt buộc ghi lý do để duyệt, đóng dấu lúc duyệt, kế toán rà soát riêng.
  if (isOutsideOrder(doc, refOrder)) {
    const reason = doc.outsideOrder?.reason?.trim();
    if (!reason) orderChecks.push({ level: 'error', code: 'po_none_reason', blocking: true, text: 'Phiếu nhập ngoài đơn (không theo đơn đặt nào): ghi "Lý do nhập ngoài đơn" mới duyệt được — đúng quy trình là lập đơn đặt, duyệt, rồi bấm "Lập phiếu nhập" ở đơn' });
    else orderChecks.push(settings.requireOrder
      ? { level: 'error', code: 'po_none', blocking: true, text: `Nhập ngoài đơn — lý do: ${reason}. Đơn vị bật "Phiếu nhập phải lập từ đơn đặt" (MH12): cần người có quyền bấm Duyệt ngoại lệ` }
      : { level: 'warn', code: 'po_none', text: `Nhập ngoài đơn — lý do: ${reason}` });
  }
  if (refOrder && doc.kind === 'receipt') {
    // Đúng quy trình: đơn đặt phải được duyệt (kể cả duyệt ngoại lệ hạn mức) rồi mới nhập kho theo đơn.
    if (refOrder.status !== 'approved') orderChecks.push({ level: 'error', code: 'po_not_approved', blocking: true, text: `Đơn đặt ${refOrder.docNo} chưa duyệt (${refOrder.status === 'pending_approval' ? 'đang chờ duyệt' : refOrder.status === 'cancelled' ? 'đã huỷ' : 'còn nháp'}) — duyệt đơn trước rồi mới duyệt phiếu nhập theo đơn` });
    const prog = orderProgress(refOrder, docs, doc.id, units);
    const q = (x: number) => x.toLocaleString('vi-VN');
    const gotBase = (sku: string) => doc.lines.filter((l) => l.lineType === 'buy' && (l.sku === sku || l.sku.slice(0, 9) === sku.slice(0, 9))).reduce((s, l) => s + l.qty * ratioIn(units, l.sku, l.unit, sku), 0);
    const inUnit = (p: OrderLineProgress, base: number) => { const r = ratioIn(units, p.sku, p.unit) || 1; return r === 1 ? `${q(base)} ${p.unit}` : `${q(Math.round((base / r) * 100) / 100)} ${p.unit} (${q(base)} ${p.baseUnit})`; };
    const over: string[] = [], price: string[] = [], partial: string[] = [];
    for (const p of prog.lines) {
      const g = gotBase(p.sku);
      if (g > p.remainingBase + 1e-6) over.push(`${p.sku} còn ${inUnit(p, p.remainingBase)} / nhận ${inUnit(p, g)}`);
      else if (g < p.remainingBase - 1e-6) partial.push(`${p.sku} còn ${inUnit(p, p.remainingBase - g)}`);
      // So đơn giá quy về cùng ĐVT của dòng đơn (đặt theo Thùng, hoá đơn theo Hộp vẫn so đúng).
      const rl = doc.lines.find((l) => l.lineType === 'buy' && l.sku === p.sku);
      const rlPrice = rl ? (rl.price / (ratioIn(units, rl.sku, rl.unit) || 1)) * (ratioIn(units, p.sku, p.unit) || 1) : 0;
      if (rl && Math.abs(rlPrice - p.price) > 0.5) price.push(`${p.sku} giá đặt ${q(p.price)} / ${p.unit}, hoá đơn ${q(rl.price)} / ${rl.unit}${rl.unit !== p.unit ? ` (= ${q(Math.round(rlPrice))} / ${p.unit})` : ''}`);
    }
    const extra = doc.lines.filter((l) => l.lineType === 'buy' && !prog.lines.some((p) => p.sku === l.sku || p.sku.slice(0, 9) === l.sku.slice(0, 9))).map((l) => l.sku);
    if (over.length || extra.length) orderChecks.push({ level: 'warn', code: 'po_over', text: `Nhận nhiều hơn đơn ${refOrder.docNo}: ${[...over, ...extra.map((x) => `${x} không có trong đơn`)].join('; ')}` });
    if (price.length) orderChecks.push({ level: 'warn', code: 'po_price', text: `Lệch đơn giá so với đơn ${refOrder.docNo}: ${price.join('; ')}` });
    orderChecks.push(partial.length
      ? { level: 'info', code: 'po_partial', text: `Giao một phần đơn ${refOrder.docNo} (đã nhận trước ${prog.received}/${prog.ordered}) — sau phiếu này còn: ${partial.join('; ')}. Lần giao sau: mở đơn → Lập phiếu nhập từ đơn` }
      : over.length || extra.length || price.length
        ? { level: 'info', code: 'po_full', text: `Nhận đủ số lượng đơn ${refOrder.docNo} — còn lệch đơn (xem cảnh báo thừa / lệch giá ở trên)` }
        : { level: 'info', code: 'po_match', text: `Nhận đủ đơn ${refOrder.docNo} — đối chiếu đơn đặt ↔ phiếu nhập ↔ hoá đơn khớp` });
  }
  const pre = doc.kind === 'receipt' ? await prepaymentFor(trx, tenantId, doc, docs) : { amount: 0 };
  const skus = [...new Set(doc.lines.filter((l) => l.sku && l.lineType === 'buy').map((l) => l.sku))];
  const history: Record<string, (PriceRow & { discountPct?: number })[]> = {};
  for (const sku of skus) history[sku] = await priceHistory(trx, tenantId, sku, doc.docDate, doc.id);
  const allSkus = [...new Set(doc.lines.map((l) => l.sku).filter(Boolean))];
  const prices = await listSupplierProducts(trx, tenantId, { partnerCode: doc.partnerCode || '-', withGeneral: true, skus: allSkus });
  let checks: Check[] = [];
  if (GOODS.includes(doc.kind)) {
    const products = await loadProducts(trx, tenantId, doc.lines.map((l) => l.sku));
    const dupInvoice = doc.invoice?.no ? docs.filter((d) => d.partnerCode === doc.partnerCode && d.invoice?.no === doc.invoice?.no) : [];
    checks = checkDoc(doc, calc, {
      policies, products, credit, prices, units, otherDocs: dupInvoice, prepaymentAvailable: pre.amount, priceWarnPct: settings.priceWarnPct,
      priceHistory: (sku) => history[sku] ?? [],
    }).filter((c) => doc.kind === 'receipt' || doc.kind === 'order' || !['no_invoice', 'gift_qty', 'price_last', 'price_fixed'].includes(c.code))
      .filter((c) => !(['gift_in', 'gift_out', 'return', 'exchange'].includes(doc.kind) && (c.code === 'near_expiry' || c.code === 'expired')));
    if (doc.kind === 'gift_out') checks = checks.filter((c) => c.code !== 'lot_missing');
    if (doc.kind !== 'exchange' && calc.orderDiscount > calc.gross - calc.lineDiscount) checks.push({ level: 'error', code: 'discount_over', blocking: true, text: `Chiết khấu trên đơn ${calc.orderDiscount.toLocaleString('vi-VN')} lớn hơn tiền hàng ${(calc.gross - calc.lineDiscount).toLocaleString('vi-VN')} — số phải trả bị âm` });
  }
  // Trả tiền theo phiếu nhập đã tất toán (hết nợ): nhắc — tiền sẽ thành khoản trả trước / trừ vào phiếu khác, dễ trả trùng.
  if (doc.kind === 'payment' && doc.status !== 'approved') {
    for (const r of docs.filter((x) => x.kind === 'receipt' && x.status === 'approved' && (doc.refIds ?? []).includes(x.id))) {
      const open = await openOf(trx, tenantId, evKeys(r));
      if (open <= 0.5) checks.push({ level: 'warn', code: 'paid_already', text: `Phiếu nhập ${r.docNo} đã trả hết (không còn nợ) — số tiền này sẽ trừ vào khoản nợ khác của NCC hoặc thành tiền trả trước; kiểm tra lại có trả trùng không` });
    }
  }
  if (doc.kind === 'payment' && doc.paymentDiscountAmount) {
    const why = await checkPaymentDiscount(trx, tenantId, doc, docs);
    if (why) checks.push({ level: 'error', code: 'payment_discount_invalid', blocking: true, text: why });
  }
  if ((doc.kind === 'cost' || doc.kind === 'rebate') && !(doc.amount && doc.amount > 0)) checks.push({ level: 'error', code: 'amount_missing', blocking: true, text: 'Chưa nhập số tiền' });
  const refRcpt = docs.filter((x) => x.kind === 'receipt' && x.status === 'approved' && (doc.refIds ?? []).includes(x.id));
  if (doc.kind === 'cost' && !refRcpt.length) checks.push({ level: 'error', code: 'cost_unassigned', blocking: true, text: 'Chi phí chưa gắn phiếu nhập đã duyệt — chọn phiếu nhập để phân bổ vào giá vốn' });
  if (doc.kind === 'rebate' && !doc.rebate && !doc.allocation?.length && !refRcpt.length) checks.push({ level: 'error', code: 'rebate_unassigned', blocking: true, text: 'Chiết khấu bổ sung chưa gắn phiếu nhập — chọn phiếu nhập được giảm giá để phân bổ giảm giá vốn' });
  checks.push(...orderChecks);
  checks.push(...(await extraChecks(trx, tenantId, doc, docs, settings)));
  // Đối soát với hoá đơn NCC đã lưu (MH22) cùng số hoá đơn: từng mã, SL, giá chưa thuế, thuế suất, tổng tiền.
  checks.push(...(await invoiceCheck(trx, tenantId, doc, docs, policies)));
  // Quy định quy tắc mã hàng: không nhập đổi mã so với đơn đặt (vd đặt mã thường, nhập mã K/M/Q/T) — phải được duyệt.
  if (doc.kind === 'receipt' && refOrder) {
    const sw = codeSwaps(refOrder, doc);
    if (sw.length) checks.push({ level: 'error', code: 'code_swap', blocking: true, text: `Nhập đổi mã so với đơn ${refOrder.docNo}: ${sw.map((x) => `${x.from} → ${x.to}`).join(', ')} — theo quy tắc mã hàng phải được duyệt (Duyệt ngoại lệ, ghi lý do)` });
  }
  const entries = postingFor(doc, calc, { accounts });
  return { prices, units, calc, checks, credit, entries, blocking: checks.filter((c) => c.blocking), prepayment: pre.amount, refOrder, priceHistory: history, accounts, priceWarnPct: settings.priceWarnPct };
}

/** CKTT trên phiếu trả tiền: phải trả cho phiếu nhập có CKTT, trả trong hạn, trả đủ phần còn lại sau CKTT, đúng số tiền CKTT. */
export async function checkPaymentDiscount(trx: Db, tenantId: string, doc: PDoc, docs: StoredDoc[]): Promise<string | null> {
  const r = docs.find((d) => d.kind === 'receipt' && d.status === 'approved' && (doc.refIds ?? []).includes(d.id));
  if (!r) return 'Chiết khấu thanh toán chỉ ghi khi phiếu trả tiền chọn đúng phiếu nhập được hưởng';
  const pct = r.paymentDiscount?.pct ?? 0;
  if (!pct) return `Phiếu nhập ${r.docNo} không có chiết khấu thanh toán`;
  if (!r.dueDate || doc.docDate > r.dueDate) return `Trả ngày ${doc.docDate.split('-').reverse().join('/')} quá hạn ${r.dueDate?.split('-').reverse().join('/') ?? ''}: không được hưởng CKTT`;
  const expect = Math.round((r.totals.total * pct) / 100);
  if (Math.abs((doc.paymentDiscountAmount ?? 0) - expect) > 1) return `CKTT của phiếu ${r.docNo} là ${expect.toLocaleString('vi-VN')} (${pct}%), phiếu ghi ${(doc.paymentDiscountAmount ?? 0).toLocaleString('vi-VN')}`;
  const open = await openOf(trx, tenantId, evKeys(r));
  if ((doc.amount ?? 0) + expect < open - 1) return `Chưa trả đủ: còn nợ ${open.toLocaleString('vi-VN')}, trả ${(doc.amount ?? 0).toLocaleString('vi-VN')} + CKTT ${expect.toLocaleString('vi-VN')}`;
  return null;
}

/** Kiểm tra theo sổ / theo chứng từ khác: nợ quá hạn của NCC, trả quá số đã nhập, xuất quà vượt tồn / sai chương trình. */
async function extraChecks(trx: Db, tenantId: string, doc: PDoc, docs: StoredDoc[], _s: PurchaseSettings): Promise<Check[]> {
  const out: Check[] = [];
  // Dòng hàng: SL phải > 0, ĐVT phải là ĐVT đã khai của mặt hàng (gửi thẳng lên máy chủ cũng không lọt) — chặn duyệt, nháp vẫn lưu được.
  const goods = doc.lines.filter((l) => l.sku && !l.newItem);
  const units = await unitsOf(trx, tenantId, goods.map((l) => l.sku));
  const fold = (x: string) => x.trim().toLowerCase();
  for (const l of goods) {
    if (!(l.qty > 0)) out.push({ level: 'error', code: 'qty_zero', blocking: true, lineKey: l.lineKey, text: `${l.sku}: số lượng phải lớn hơn 0` });
    const us = units[l.sku];
    // Mã không có trong danh mục / dòng bỏ trống ĐVT: không nhập kho được (không quy đổi được) — chặn duyệt.
    if (!us?.length) { out.push({ level: 'error', code: 'sku_unknown', blocking: true, lineKey: l.lineKey, text: `${l.sku}: mã chưa có trong danh mục mặt hàng — chọn mã có sẵn hoặc khai mặt hàng trước` }); continue; }
    if (!l.unit.trim()) { out.push({ level: 'error', code: 'unit_unknown', blocking: true, lineKey: l.lineKey, text: `${l.sku}: chưa chọn ĐVT (có: ${us.map((u) => u.unit).join(', ')})` }); continue; }
    if (!us.some((u) => fold(u.unit) === fold(l.unit))) out.push({ level: 'error', code: 'unit_unknown', blocking: true, lineKey: l.lineKey, text: `${l.sku}: ĐVT "${l.unit}" chưa khai cho mặt hàng (đang có: ${us.map((u) => u.unit).join(', ')})` });
  }
  if ((doc.kind === 'receipt' || doc.kind === 'order') && doc.partnerCode) {
    const overdue = await overdueOf(trx, tenantId, doc.partnerCode, docs, doc.docDate);
    const amt = overdue.reduce((s, x) => s + x.remaining, 0);
    if (amt > 0) out.push({ level: 'warn', code: 'credit_overdue', text: `NCC đang có ${overdue.length} khoản nợ quá hạn, tổng ${amt.toLocaleString('vi-VN')} (khoản cũ nhất hạn ${overdue[0]!.dueDate.split('-').reverse().join('/')}) — nên thanh toán trước khi nhập thêm` });
  }
  // Trả / đổi trả đi: không quá số đã nhận ở phiếu gốc trừ phần đã trả ở phiếu khác.
  if ((doc.kind === 'return' || doc.kind === 'exchange') && doc.refIds?.length) {
    const orig = docs.filter((x) => x.kind === 'receipt' && (doc.refIds ?? []).includes(x.id));
    // Chỉ phiếu trả ĐÃ DUYỆT mới tính là đã trả: phiếu nháp / chờ duyệt chưa đi đâu, duyệt nó thì kiểm lại lúc đó.
    const others = docs.filter((x) => x.id !== doc.id && x.status === 'approved' && (x.kind === 'return' || x.kind === 'exchange') && (x.refIds ?? []).some((r) => (doc.refIds ?? []).includes(r)));
    const qty = (ds: PDoc[], f: (l: PDoc['lines'][number], d: PDoc) => boolean) => {
      const m = new Map<string, number>();
      for (const d of ds) for (const l of d.lines) if (f(l, d)) m.set(l.sku, (m.get(l.sku) ?? 0) + l.qty);
      return m;
    };
    const got = qty(orig, () => true);
    const back = qty(others, (l, d) => d.kind === 'return' || l.dir === 'out');
    const now = qty([doc], (l) => doc.kind === 'return' || l.dir === 'out');
    for (const [sku, q] of now) {
      const can = (got.get(sku) ?? 0) - (back.get(sku) ?? 0);
      if (q > can) out.push({ level: 'error', code: 'return_over', blocking: true, text: `${sku}: trả ${q} nhưng phiếu gốc ${orig.map((o) => o.docNo).join(', ')} chỉ còn ${Math.max(0, can)} có thể trả (đã nhận ${got.get(sku) ?? 0}, đã trả ${back.get(sku) ?? 0})` });
    }
  }
  if (doc.kind === 'gift_in') for (const l of doc.lines.filter((x) => !(x.price > 0))) out.push({ level: 'error', code: 'gift_value', blocking: true, lineKey: l.lineKey, text: `${l.sku || 'Dòng quà'}: nhập giá trị hợp lý / ĐVT để ghi sổ (Nợ 1561 / Có 711)` });
  // Xuất quà: không vượt tồn quà tại chi nhánh; chương trình phải có quà nhập.
  if (doc.kind === 'gift_out') {
    const approved = docs.filter((x) => x.status === 'approved' && x.id !== doc.id && x.branchCode === doc.branchCode);
    for (const l of doc.lines) {
      const inQty = approved.filter((x) => x.kind === 'gift_in' || (x.kind === 'receipt' && (x.gift || x.lines.some((y) => y.lineType === 'gift_consumer'))))
        .flatMap((x) => x.lines.filter((y) => y.sku === l.sku && (x.gift || x.kind === 'gift_in' || y.lineType === 'gift_consumer') && (!l.program || (y.program ?? x.gift?.program ?? '') === l.program))).reduce((s, y) => s + y.qty, 0);
      const outQty = approved.filter((x) => x.kind === 'gift_out').flatMap((x) => x.lines.filter((y) => y.sku === l.sku && (!l.program || y.program === l.program))).reduce((s, y) => s + y.qty, 0);
      const left = inQty - outQty;
      if (l.qty > left) out.push({ level: 'error', code: 'gift_over', blocking: true, lineKey: l.lineKey, text: `${l.sku}: xuất ${l.qty} nhưng tồn quà${l.program ? ` chương trình ${l.program}` : ''} tại chi nhánh chỉ còn ${Math.max(0, left)}` });
      if (l.program && inQty === 0) out.push({ level: 'warn', code: 'gift_program', lineKey: l.lineKey, text: `${l.sku}: chưa có quà nào nhập theo chương trình ${l.program} — kiểm tra lại chương trình` });
    }
  }
  return out;
}
