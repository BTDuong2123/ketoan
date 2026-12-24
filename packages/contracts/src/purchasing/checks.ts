/** Kiểm tra phiếu mua trước khi duyệt: hạn mức, giá, quà, lô hạn. */
import { priceFor, type ProductUnit, type SupplierProduct } from './purchase-prices.js';
import type { Policy, Product, PDoc, LineType, PLine } from './types.js';
import { num, TAX_RATE } from './arithmetic.js';
import { policiesFor, giftMatches, lc } from './gifts.js';
import { exclusiveBySku, policiesForSku, policyApplies, type DocCalc, findPolicy } from './discounts.js';
import { daysBetween } from './payment-terms.js';

/* ------------------------------------------------------------------ hạn mức công nợ */

export interface CreditStatus { scope: string; limit: number; current: number; openOrders: number; thisDoc: number; after: number; remaining: number; exceeded: number; warn: boolean; policy?: string }

/** current = nợ đang có; openOrders = đơn đặt / phiếu chưa duyệt khác; thisDoc = phiếu đang lập. */
export function creditStatus(limitPolicy: Policy | undefined, current: number, openOrders: number, thisDoc: number, branchCode?: string): CreditStatus | undefined {
  if (!limitPolicy) return undefined;
  const branches = (limitPolicy.rule.branches as Record<string, number> | undefined) ?? {};
  const limit = branchCode && branches[branchCode] !== undefined ? branches[branchCode]! : num(limitPolicy.rule.limit);
  const after = current + openOrders + thisDoc;
  const warnPct = num(limitPolicy.rule.warnPct) || 90;
  return {
    scope: branchCode && branches[branchCode] !== undefined ? `Chi nhánh ${branchCode}` : limitPolicy.scope.brandCode ? `Nhãn ${limitPolicy.scope.brandCode}` : `NCC ${limitPolicy.scope.partnerCode ?? ''}`,
    limit, current, openOrders, thisDoc, after, remaining: limit - after, exceeded: Math.max(0, after - limit), warn: after >= (limit * warnPct) / 100, policy: limitPolicy.code,
  };
}

/* ------------------------------------------------------------------ cảnh báo */

export type Level = 'info' | 'warn' | 'error';

export interface Check { level: Level; code: string; text: string; lineKey?: string; blocking?: boolean }
export interface PriceRow { date: string; partnerCode: string; docNo: string; unitPrice: number; includesVat: boolean; unit?: string; qty?: number }

export interface CheckCtx {
  policies: Policy[];
  products: Product[];
  /** Lịch sử giá mua theo mã (mới nhất trước). */
  priceHistory: (sku: string) => PriceRow[];
  credit?: CreditStatus[];
  otherDocs: PDoc[];
  partnerTaxCode?: string;
  prepaymentAvailable?: number;
  /** Đơn đặt hàng mà phiếu nhập này giao theo (đối chiếu 3 bên). */
  refOrder?: PDoc;
  /** Mặt hàng & giá mua của NCC (supplier_products) + ĐVT của các mã — so giá cố định. */
  prices?: SupplierProduct[];
  units?: Record<string, ProductUnit[]>;
  /** Mức lệch giá cảnh báo (%) — cài đặt chung của đơn vị (mặc định 2). */
  priceWarnPct?: number;
}

/**
 * QUÀ THEO CHƯƠNG TRÌNH (mua X tặng Y) — một phép tính dùng chung cho kiểm tra, bảng khuyến mại và tự thêm dòng quà:
 * gộp hàng mua cùng mã (cùng ĐVT với dòng đầu), mỗi chính sách promo_gift khớp (NCC, nhãn của mặt hàng, mã, chi nhánh, ngày)
 * cho số quà được tặng = ⌊SL mua / X⌋ × Y; "got" = tổng SL các dòng quà đúng loại, đúng mã quà trên phiếu.
 */
export interface GiftPlanRow {
  key: string; policy: Policy; sku: string; buyLineKey: string;
  /** SL đang mua theo ĐVT mua của dòng chính sách (đã quy đổi). */
  buyQty: number; unit: string;
  buy: number; get: number; giftSku: string; giftUnit: string; lineType: LineType; expected: number; got: number;
  /** Cộng dồn: đủ nhiều mốc thì tặng nhiều lần. */
  repeat: boolean;
  /** Mua thêm bao nhiêu (ĐVT mua) để được tặng thêm (0 = không còn mốc). */
  toNext: number;
  /** Dòng thứ mấy của chính sách. */
  row: number;
}

export function giftPlan(doc: PDoc, policies: Policy[]): GiftPlanRow[] {
  if (doc.kind !== 'receipt' && doc.kind !== 'order') return [];
  policies = policiesFor(doc, policies);
  const ex = exclusiveBySku(doc, policies);
  const all = policies;
  const out: GiftPlanRow[] = [];
  const bySku = new Map<string, PLine[]>();
  for (const l of doc.lines) if (l.lineType === 'buy' && l.sku) bySku.set(l.sku, [...(bySku.get(l.sku) ?? []), l]);
  for (const [sku, ls] of bySku) {
    const first = ls[0]!;
    const ctx = { date: doc.docDate, partnerCode: doc.partnerCode, brandCode: first.brandCode ?? doc.brandCode, branchCode: doc.branchCode, sku };
    const hit = ex.get(sku);
    for (const p of policiesForSku(ex, all, sku).filter((x) => x.kind === 'promo_gift')) {
      if (!policyApplies(p, { ...ctx, sku })) continue;
      const lineType: LineType = p.rule.splitIntoCost ? 'gift_seller' : 'gift_consumer';
      for (const m of giftMatches(p, sku, ls)) {
        if (hit?.winner === p && hit.winnerRow !== undefined && hit.winnerRow !== m.index) continue;
        const gr = m.item.giftRatios ?? (m.giftSku === sku ? m.item.buyRatios : undefined) ?? {};
        const toGiftUnit = (l: PLine) => (lc(l.unit) === lc(m.giftUnit) ? l.qty : gr[lc(l.unit)] && gr[lc(m.giftUnit)] ? (l.qty * gr[lc(l.unit)]!) / gr[lc(m.giftUnit)]! : 0);
        const got = doc.lines.filter((x) => x.lineType === lineType && x.sku === m.giftSku && (!x.program || x.program === p.code)).reduce((t, x) => t + toGiftUnit(x), 0);
        out.push({ key: `${p.code}|${m.index}|${sku}`, policy: p, sku, buyLineKey: first.lineKey, buyQty: m.buyQty, unit: m.unit, buy: m.buy, get: m.get, giftSku: m.giftSku, giftUnit: m.giftUnit,
          lineType, expected: m.expected, got: Math.round(got * 1000) / 1000, repeat: m.repeat, toNext: m.toNext, row: m.index });
      }
    }
  }
  return out;
}

export function checkDoc(doc: PDoc, calc: DocCalc, c: CheckCtx): Check[] {
  const out: Check[] = [];
  const ctx = { date: doc.docDate, partnerCode: doc.partnerCode, brandCode: doc.brandCode, branchCode: doc.branchCode };
  // Dòng hàng mới chưa có mã: đơn đặt được (gắn mã khi hàng về); phiếu nhập / trả phải gắn mã trước khi duyệt.
  const noSku = doc.lines.filter((l) => !l.sku && l.qty > 0);
  if (noSku.length) out.push(doc.kind === 'order'
    ? { level: 'info', code: 'new_item', text: `${noSku.length} dòng hàng mới chưa có mã (${noSku.slice(0, 3).map((l) => l.name || l.supplierSku || '?').join(', ')}${noSku.length > 3 ? '…' : ''}) — gắn mã khi hàng về kho` }
    : { level: 'error', code: 'new_item_unlinked', blocking: true, text: `${noSku.length} dòng chưa có mã hàng (${noSku.slice(0, 3).map((l) => l.name || l.supplierSku || '?').join(', ')}) — tạo / chọn mã hàng cho dòng trước khi duyệt` });
  // Dòng hàng mua phải có đơn giá (hàng tặng thì chọn loại hàng tặng) — đơn / phiếu tổng 0 không được gửi duyệt / duyệt.
  if (['order', 'receipt', 'return', 'exchange'].includes(doc.kind)) {
    const noPrice = doc.lines.filter((l) => l.lineType === 'buy' && l.qty > 0 && !(l.price > 0));
    if (noPrice.length) out.push({ level: 'error', code: 'price_missing', blocking: true, lineKey: noPrice[0]!.lineKey, text: `${noPrice.length} dòng hàng mua chưa có đơn giá (${noPrice.slice(0, 3).map((l) => l.sku || l.name || '?').join(', ')}${noPrice.length > 3 ? '…' : ''}) — nhập đơn giá, hàng tặng thì chọn loại hàng tặng` });
    // Đơn đặt / phiếu nhập toàn hàng tặng (nhập giá 0 thì dòng thành hàng tặng) → tổng 0: không phải đơn mua.
    if ((doc.kind === 'order' || doc.kind === 'receipt') && doc.lines.length && !doc.lines.some((l) => l.lineType === 'buy' && l.qty > 0 && l.price > 0)) {
      out.push({ level: 'error', code: 'no_buy_line', blocking: true, text: `${doc.kind === 'order' ? 'Đơn đặt' : 'Phiếu nhập'} chưa có dòng hàng mua có đơn giá (tổng tiền 0) — nhập đơn giá cho hàng mua; chỉ có quà / hàng tặng thì lập phiếu Nhận quà` });
    }
  }
  for (const l of doc.lines.filter((x) => x.lineType === 'buy' && x.sku && !c.products.find((p) => p.sku === x.sku)?.isGiftItem)) {
    // Giá mua: so giá cố định (chính sách) và lần mua gần nhất.
    const fixed = priceFor(c.prices ?? [], { date: doc.docDate, partnerCode: doc.partnerCode, sku: l.sku, unit: l.unit }, c.units?.[l.sku] ?? []);
    const warnPct = c.priceWarnPct ?? 2;
    const rate = TAX_RATE[l.taxCode] ?? 0;
    /** Quy giá về cùng loại với phiếu (gồm / chưa VAT) rồi mới so. */
    const sameBasis = (price: number, includesVat: boolean) => (includesVat === doc.priceIncludesVat ? price : includesVat ? Math.round(price / (1 + rate / 100)) : Math.round(price * (1 + rate / 100)));
    if (fixed) {
      const fp = sameBasis(fixed.price, Boolean(fixed.row.priceIncludesVat));
      const diff = fp ? ((l.price - fp) / fp) * 100 : 0;
      if (Math.abs(diff) > warnPct) out.push({ level: Math.abs(diff) > warnPct * 2 ? 'error' : 'warn', code: 'price_fixed', lineKey: l.lineKey, text: `${l.sku}: đơn giá ${l.price.toLocaleString('vi-VN')} lệch ${diff > 0 ? '+' : ''}${diff.toFixed(1)}% so với giá cố định ${fp.toLocaleString('vi-VN')} / ${l.unit}${fixed.row.partnerCode ? '' : ' (giá chung)'}` });
    }
    const last = c.priceHistory(l.sku)[0];
    if (last) {
      const lp = sameBasis(last.unitPrice, last.includesVat);
      const diff = ((l.price - lp) / lp) * 100;
      if (Math.abs(diff) > warnPct) out.push({ level: 'warn', code: 'price_last', lineKey: l.lineKey, text: `${l.sku}: đơn giá ${diff > 0 ? 'cao' : 'thấp'} hơn lần nhập gần nhất ${Math.abs(diff).toFixed(1)}% (${lp.toLocaleString('vi-VN')} — phiếu ${last.docNo} ngày ${last.date})` });
    }
  }
  // Quà theo chương trình (mua X tặng Y): số được tặng so với số trên phiếu — cùng một phép tính với bảng khuyến mại.
  for (const g of giftPlan(doc, c.policies).filter((x) => x.expected !== x.got)) {
    out.push({ level: 'warn', code: 'gift_qty', lineKey: g.buyLineKey, text: `${g.policy.name}: mua ${g.buyQty} → được tặng ${g.expected} (${g.lineType === 'gift_seller' ? 'KM người bán, chia giá' : 'KM người tiêu dùng'}), phiếu ghi ${g.got} → ${g.got < g.expected ? `thiếu ${g.expected - g.got}` : `thừa ${g.got - g.expected}`}` });
  }
  // Lô / hạn dùng (khi hàng thực nhận vào kho — đơn đặt chưa có lô).
  for (const l of doc.kind === 'order' ? [] : doc.lines) {
    const p = c.products.find((x) => x.sku === l.sku);
    // Theo nhãn của mặt hàng trong danh mục; hàng mua (không phải quà) xét thêm nhãn chính của phiếu — mã nhãn trong danh mục
    // có thể khác cách gọi nhãn ở chính sách (ví dụ danh mục ghi mã hãng, chính sách ghi ANLENE).
    const lotCtx = { date: doc.docDate, partnerCode: doc.partnerCode, sku: l.sku, branchCode: doc.branchCode };
    const lotPolicy = findPolicy(c.policies, 'lot_tracking', { ...lotCtx, brandCode: p?.brandCode })
      ?? (l.lineType !== 'gift_consumer' && !p?.isGiftItem ? findPolicy(c.policies, 'lot_tracking', { ...lotCtx, brandCode: doc.brandCode }) : undefined);
    const tracked = p?.trackLot || Boolean(lotPolicy && lotPolicy.rule.required !== false);
    if (tracked && (!l.lotNo || !l.expDate)) out.push({ level: 'error', code: 'lot_missing', lineKey: l.lineKey, blocking: true, text: `${l.sku}: mặt hàng theo dõi lô — nhập số lô và hạn dùng` });
    if (l.expDate) {
      const left = daysBetween(doc.docDate, l.expDate);
      if (left < 0) out.push({ level: 'error', code: 'expired', lineKey: l.lineKey, blocking: true, text: `${l.sku} lô ${l.lotNo ?? ''}: đã hết hạn (${l.expDate})` });
      else if (left <= 30) out.push({ level: left <= 7 ? 'error' : 'warn', code: 'near_expiry', lineKey: l.lineKey, text: `${l.sku} lô ${l.lotNo ?? ''}: còn ${left} ngày hết hạn (${l.expDate})` });
    }
  }
  // Hạn mức công nợ.
  for (const cs of c.credit ?? []) {
    if (cs.exceeded > 0) out.push({ level: 'error', code: 'credit_exceeded', blocking: !doc.override, text: `${cs.scope}: vượt hạn mức ${cs.exceeded.toLocaleString('vi-VN')} (nợ sau phiếu ${cs.after.toLocaleString('vi-VN')} / hạn mức ${cs.limit.toLocaleString('vi-VN')})${doc.override ? ` — đã duyệt ngoại lệ bởi ${doc.override.by}` : ' — cần duyệt ngoại lệ'}` });
    else if (cs.warn) out.push({ level: 'warn', code: 'credit_near', text: `${cs.scope}: đã dùng ${Math.round((cs.after / cs.limit) * 100)}% hạn mức, còn ${cs.remaining.toLocaleString('vi-VN')}` });
  }
  // Hoá đơn: trùng số cùng NCC, lệch tổng.
  if (doc.invoice?.no) {
    const dup = c.otherDocs.find((d) => d.id !== doc.id && (d.status === 'approved' || d.status === 'pending_approval') && d.partnerCode === doc.partnerCode && d.invoice?.no === doc.invoice?.no && (d.invoice?.serial ?? '') === (doc.invoice?.serial ?? ''));
    if (dup) out.push({ level: 'error', code: 'invoice_dup', blocking: true, text: `Hoá đơn ${doc.invoice.no} của NCC này đã nhập ở phiếu ${dup.docNo}` });
    if (doc.invoice.total && Math.abs(doc.invoice.total - calc.payable) >= 1) out.push({ level: 'warn', code: 'invoice_total', text: `Tổng hoá đơn ${doc.invoice.total.toLocaleString('vi-VN')} lệch ${(doc.invoice.total - calc.payable).toLocaleString('vi-VN')} so với tổng tính ${calc.payable.toLocaleString('vi-VN')}` });
  } else if (doc.kind === 'receipt') {
    out.push({ level: 'info', code: 'no_invoice', text: 'Chưa có hoá đơn: hàng về trước, bổ sung hoá đơn sau (thuế đầu vào chưa khấu trừ)' });
  }
  if (c.refOrder) {
    const bad = threeWayMatch(c.refOrder, doc).filter((m) => !m.ok);
    out.push(bad.length
      ? { level: 'warn', code: 'po_mismatch', text: `Lệch đơn đặt ${c.refOrder.docNo}: ${bad.map((m) => `${m.sku} ${m.text}`).join('; ')}` }
      : { level: 'info', code: 'po_match', text: `Khớp đơn đặt ${c.refOrder.docNo} (số lượng, đơn giá) — đối chiếu 3 bên đơn đặt ↔ phiếu nhập ↔ hoá đơn đạt` });
  }
  if (c.prepaymentAvailable) out.push({ level: 'info', code: 'prepayment', text: `NCC còn ${c.prepaymentAvailable.toLocaleString('vi-VN')} tiền ứng trước — tự đối trừ khi duyệt, không ghi trả trùng` });
  return out;
}

/* ------------------------------------------------------------------ lô / hạn dùng */

export interface LotStock { sku: string; lotNo: string; expDate: string; mfgDate?: string; branchCode: string; qty: number; unitCost: number; partnerCode: string; docNo: string; receivedAt: string }

export const EXPIRY_MARKS = [30, 15, 7];

export function expiryState(expDate: string, asOf: string): { days: number; level: 'ok' | 'm30' | 'm15' | 'm7' | 'expired' } {
  const days = daysBetween(asOf, expDate);
  return { days, level: days < 0 ? 'expired' : days <= 7 ? 'm7' : days <= 15 ? 'm15' : days <= 30 ? 'm30' : 'ok' };
}

/** FEFO: chọn xuất lô hạn xa hơn trong khi cùng chi nhánh còn lô hạn gần → cảnh báo. */
export function fefoCheck(lots: LotStock[], pick: { sku: string; lotNo: string; branchCode: string }): string | null {
  const same = lots.filter((l) => l.sku === pick.sku && l.branchCode === pick.branchCode && l.qty > 0).sort((a, b) => a.expDate.localeCompare(b.expDate));
  const chosen = same.find((l) => l.lotNo === pick.lotNo);
  const first = same[0];
  if (!chosen || !first || first.lotNo === chosen.lotNo || first.expDate === chosen.expDate) return null;
  return `Đang chọn lô ${chosen.lotNo} (hạn ${chosen.expDate}) trong khi còn ${first.qty} lô ${first.lotNo} hạn gần hơn (${first.expDate}) — nên xuất lô ${first.lotNo} trước (FEFO)`;
}

/* ------------------------------------------------------------------ đối chiếu 3 bên: đơn đặt ↔ phiếu nhập ↔ hoá đơn */

export interface MatchRow { sku: string; orderQty: number; receiptQty: number; orderPrice: number; receiptPrice: number; ok: boolean; text: string }

export function threeWayMatch(order: PDoc, receipt: PDoc): MatchRow[] {
  const skus = [...new Set([...order.lines, ...receipt.lines].filter((l) => l.lineType === 'buy').map((l) => l.sku))];
  return skus.map((sku) => {
    const o = order.lines.filter((l) => l.sku === sku && l.lineType === 'buy');
    const r = receipt.lines.filter((l) => l.sku === sku && l.lineType === 'buy');
    const oq = o.reduce((s, l) => s + l.qty, 0), rq = r.reduce((s, l) => s + l.qty, 0);
    const op = o[0]?.price ?? 0, rp = r[0]?.price ?? 0;
    const ok = oq === rq && op === rp;
    const text = ok ? 'Khớp' : [oq !== rq && `SL đặt ${oq} / nhận ${rq}`, op !== rp && `giá đặt ${op.toLocaleString('vi-VN')} / hoá đơn ${rp.toLocaleString('vi-VN')}`].filter(Boolean).join(' · ');
    return { sku, orderQty: oq, receiptQty: rq, orderPrice: op, receiptPrice: rp, ok, text };
  });
}

/* ------------------------------------------------------------------ thưởng giảm giá vốn: phần còn tồn / phần đã bán */

/** Thưởng phân bổ cho một mã: phần tương ứng hàng còn tồn giảm 1561 (giá vốn tồn), phần đã bán ghi giảm 632. */
export function splitStockSold(amount: number, purchasedQty: number, onHandQty: number): { stock: number; sold: number } {
  if (!purchasedQty) return { stock: 0, sold: amount };
  const stock = Math.round((amount * Math.min(onHandQty, purchasedQty)) / purchasedQty);
  return { stock, sold: amount - stock };
}
