/** Quà tặng, chiết khấu thương mại theo chính sách. */
import type { PDoc, Policy, PLine } from './types.js';
import { num } from './arithmetic.js';

/** Chính sách còn áp cho phiếu: bỏ các chính sách người dùng đã bỏ tích trên phiếu (doc.skipPolicies). */
export const policiesFor = (doc: Pick<PDoc, 'skipPolicies'>, policies: Policy[]) => (doc.skipPolicies?.length ? policies.filter((p) => !doc.skipPolicies!.includes(p.code)) : policies);

/** Mức tổng đơn tối thiểu để chính sách CK trên đơn được tự áp (CK số tiền không khai mức: phải lớn hơn số CK). */
export const tradeDiscountMin = (p: Policy) => num(p.rule.minOrder) || (num(p.rule.pct) ? 0 : num(p.rule.amount) + 1);

export const tradeDiscountReady = (p: Policy, net: number) => net >= tradeDiscountMin(p);

/**
 * CỘNG DỒN (rule.repeat) — đủ điều kiện nhiều lần thì được hưởng nhiều lần:
 *   - mua X tặng Y: mặc định CỘNG DỒN (mua 2 tặng 1 → mua 4 tặng 2); tắt = chỉ tặng một lần (mua 4 vẫn tặng 1);
 *   - CK số tiền cố định trên đơn có mức "Áp khi tổng đơn từ": mặc định MỘT LẦN; bật = mỗi đủ một mức giảm một lần
 *     (từ 50 triệu giảm 2 triệu → đơn 100 triệu giảm 4 triệu);
 *   - CK %, bậc số lượng, CK theo mã: vốn tính theo tiền / từng ĐVT nên không có lựa chọn này.
 */
export const canRepeat = (p: Pick<Policy, 'kind' | 'rule'>) => p.kind === 'promo_gift' || (p.kind === 'trade_discount' && !num(p.rule.pct) && num(p.rule.minOrder) > 0);

export const isRepeat = (p: Pick<Policy, 'kind' | 'rule'>) => (p.kind === 'promo_gift' ? p.rule.repeat !== false : canRepeat(p) && p.rule.repeat === true);

/** Số lần được hưởng CK số tiền trên đơn ở tổng đơn net (0 = chưa đủ điều kiện). */
export const tradeTimes = (p: Policy, net: number) => (!tradeDiscountReady(p, net) ? 0 : isRepeat(p) ? Math.floor(net / num(p.rule.minOrder)) : 1);

/** Số quà mua X tặng Y được với số lượng mua qty. */
export const giftQty = (p: Policy, qty: number) => { const b = num(p.rule.buy), g = num(p.rule.get); return !b || !g || qty < b ? 0 : isRepeat(p) ? Math.floor(qty / b) * g : g; };

/**
 * MUA X TẶNG Y nhiều dòng (rule.items): mỗi dòng "mua <SL> <ĐVT> mã A → tặng <SL> <ĐVT> mã B", mỗi dòng có cộng dồn / áp riêng riêng.
 * So sánh theo ĐVT NHỎ NHẤT: máy chủ ghi kèm tỉ lệ quy đổi của mã mua / mã tặng khi lưu (buyRatios / giftRatios, khoá = ĐVT viết
 * thường) — dòng phiếu ghi ĐVT nào cũng quy đổi đúng (mua 1 Thùng = 24 Lon: phiếu ghi 6 Lốc hay 24 Lon đều đủ).
 * Chính sách cũ một dòng (rule.buy / get / giftSku, mã ở phạm vi) đọc như một dòng: ĐVT trống = theo ĐVT của dòng phiếu.
 */
export interface GiftItem {
  /** Mã hàng mua ('' = mọi mã trong phạm vi chính sách — chỉ chính sách cũ). */
  sku: string;
  buyQty: number;
  /** ĐVT mua ('' = theo ĐVT của dòng phiếu). */
  buyUnit: string;
  /** Mã hàng tặng ('' = chính mã mua). */
  giftSku?: string;
  getQty: number;
  /** ĐVT tặng ('' = cùng ĐVT với dòng mua). */
  getUnit: string;
  /** Cộng dồn (mặc định có): đủ mấy lần tặng mấy lần. */
  repeat?: boolean;
  apply?: 'exclusive';
  note?: string;
  buyRatios?: Record<string, number>;
  giftRatios?: Record<string, number>;
}

export function giftItemsOf(p: Pick<Policy, 'rule' | 'scope'>): GiftItem[] {
  if (Array.isArray(p.rule.items)) return p.rule.items as GiftItem[];
  const buy = num(p.rule.buy), get = num(p.rule.get);
  return buy && get ? [{ sku: p.scope?.sku ?? '', buyQty: buy, buyUnit: '', giftSku: String(p.rule.giftSku ?? ''), getQty: get, getUnit: '', repeat: p.rule.repeat !== false, ...(p.rule.apply === 'exclusive' ? { apply: 'exclusive' as const } : {}) }] : [];
}

/** Mua X tặng Y nhiều dòng: bao nhiêu dòng cộng dồn / áp riêng (để hiện ô tích ở danh sách: tất cả / không / theo dòng). */
export function giftFlags(p: Pick<Policy, 'rule' | 'scope'>): { rows: number; repeat: number; exclusive: number } {
  const it = giftItemsOf(p);
  return { rows: it.length, repeat: it.filter((i) => i.repeat !== false).length, exclusive: it.filter((i) => i.apply === 'exclusive' || p.rule.apply === 'exclusive').length };
}

export const lc = (u?: string) => (u ?? '').trim().toLowerCase();

/** Kết quả một dòng mua X tặng Y trên các dòng mua của một mã. */
export interface GiftMatch {
  index: number; item: GiftItem; sku: string; giftSku: string;
  /** SL mua (theo ĐVT mua của dòng chính sách) và ĐVT đó. */
  buyQty: number; unit: string; buy: number;
  get: number; giftUnit: string; repeat: boolean; exclusive: boolean;
  expected: number; toNext: number;
  /** Giá trị quà ước tính (để chọn chương trình áp riêng lợi hơn). */
  value: number;
}

export function giftMatches(p: Policy, sku: string, ls: PLine[]): GiftMatch[] {
  const out: GiftMatch[] = [];
  giftItemsOf(p).forEach((item, index) => {
    if ((item.sku && item.sku !== sku) || !item.buyQty || !item.getQty || !ls.length) return;
    const first = ls[0]!;
    const unit = item.buyUnit || first.unit;
    const r = item.buyRatios ?? {};
    const ratio = (u: string) => (lc(u) === lc(unit) ? r[lc(unit)] ?? 1 : r[lc(u)]);
    const unitRatio = r[lc(unit)] ?? 1;
    // SL mua quy về ĐVT mua của chính sách: dòng ĐVT khác quy qua ĐVT nhỏ nhất; ĐVT chưa biết tỉ lệ thì không tính.
    const base = ls.reduce((t, l) => { const k = ratio(l.unit); return t + (k ? l.qty * k : 0); }, 0);
    const buyQty = Math.round((base / unitRatio) * 1000) / 1000;
    const repeat = item.repeat !== false;
    const times = buyQty < item.buyQty ? 0 : repeat ? Math.floor(buyQty / item.buyQty + 1e-9) : 1;
    const giftSku = item.giftSku || sku;
    const giftUnit = item.getUnit || (giftSku === sku ? unit : first.unit);
    const toNext = repeat ? Math.round((item.buyQty - (buyQty % item.buyQty)) * 1000) / 1000 : buyQty < item.buyQty ? Math.round((item.buyQty - buyQty) * 1000) / 1000 : 0;
    const gross = ls.reduce((t, l) => t + l.qty * l.price, 0);
    const giftBase = (item.giftRatios ?? (giftSku === sku ? r : {}))[lc(giftUnit)] ?? 1;
    const value = base ? (gross / base) * times * item.getQty * giftBase : 0;
    out.push({ index, item, sku, giftSku, buyQty, unit, buy: item.buyQty, get: item.getQty, giftUnit, repeat, exclusive: p.rule.apply === 'exclusive' || item.apply === 'exclusive', expected: times * item.getQty, toNext, value });
  });
  return out;
}
