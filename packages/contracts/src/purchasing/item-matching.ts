/** Dò mã hàng của mình từ tên hàng trên hoá đơn nhà cung cấp. */
import { type ProductUnit } from './purchase-prices.js';
import type { ItemAlias, InvoiceLine, MatchSource, MatchCandidate } from './invoice-types.js';

/* ------------------------------------------------------------------ chuẩn hoá chữ */

/** Bỏ dấu, chữ thường, gom khoảng trắng; "400 g" → "400g". */
export const normText = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase()
  .replace(/(\d)[.,](\d{3})(?!\d)/g, '$1$2').replace(/(\d)\s+(g|gr|kg|ml|l|lit|lon|hop|goi|chai|tui|vien)\b/g, '$1$2')
  .replace(/[^a-z0-9%]+/g, ' ').replace(/\s+/g, ' ').trim();

/** Khoá tên để học / tra (bỏ dấu, bỏ ký tự lạ). */
export const nameKey = (s: string) => normText(s);

export const unitKey = (s: string) => normText(s).replace(/\s/g, '');
const tokens = (s: string) => normText(s).split(' ').filter((t) => t.length > 1 || /\d/.test(t));

/** Quy cách trong tên (400g, 1.7kg, 180ml, 48 hộp…) — khác quy cách thì không phải cùng hàng dù tên gần giống. */
const specs = (s: string) => new Set(normText(s).match(/\d+(?:\.\d+)?(?:g|gr|kg|ml|l|lit|lon|hop|goi|chai|tui|vien|%)?/g) ?? []);

/** Điểm giống nhau 0–1 giữa hai tên hàng: trùng từ (Dice) + trùng cụm 2 ký tự; lệch quy cách thì giảm mạnh. */
export function nameScore(a: string, b: string): number {
  const ta = tokens(a), tb = tokens(b);
  if (!ta.length || !tb.length) return 0;
  const sb = new Set(tb);
  const common = ta.filter((t) => sb.has(t)).length;
  const dice = (2 * common) / (ta.length + tb.length);
  const big = (s: string) => { const x = normText(s).replace(/\s/g, ''); const o: string[] = []; for (let i = 0; i < x.length - 1; i++) o.push(x.slice(i, i + 2)); return o; };
  const ba = big(a), bb = big(b);
  const pool = new Map<string, number>(); for (const g of bb) pool.set(g, (pool.get(g) ?? 0) + 1);
  let hit = 0; for (const g of ba) { const n = pool.get(g) ?? 0; if (n > 0) { hit++; pool.set(g, n - 1); } }
  const bigram = ba.length + bb.length ? (2 * hit) / (ba.length + bb.length) : 0;
  let score = 0.55 * dice + 0.45 * bigram;
  const sa = specs(a), sp = specs(b);
  if (sa.size && sp.size) {
    const same = [...sa].some((x) => sp.has(x));
    score *= same ? 1 : 0.55;
  }
  return Math.round(Math.min(1, score) * 1000) / 1000;
}

/* ------------------------------------------------------------------ nhận diện mã */

export interface MatchSources {
  /** Bảng nhận diện đã học của NCC. */
  aliases: Pick<ItemAlias, 'supplierSku' | 'supplierName' | 'supplierUnit' | 'sku' | 'unit'>[];
  /** Khai mặt hàng của NCC (mã / tên bên NCC). */
  declared: { sku: string; unit: string; supplierSku?: string; supplierName?: string }[];
  /** Danh mục mặt hàng (để NCC ghi đúng mã mình + gợi ý theo tên). */
  products: { sku: string; name: string; unit?: string }[];
  /** ĐVT của từng mã (đoán ĐVT bên mình theo ĐVT NCC ghi). */
  units: Record<string, ProductUnit[]>;
}

/**
 * ĐVT bên mình cho ĐVT NCC ghi: trùng tên ĐVT đã khai của mã → dùng; có ĐVT đã học / đã khai (fallback) → dùng.
 * NCC có ghi ĐVT mà mã KHÔNG có ĐVT đó → '' (chưa biết): KHÔNG đoán, vì 10 Thùng ghi thành 10 Hộp là sai số lượng —
 * người dùng chọn ĐVT tương ứng (phần mềm học cặp này). NCC không ghi ĐVT → ĐVT mua mặc định → ĐVT nhỏ nhất.
 */
export function unitFor(units: ProductUnit[] | undefined, supplierUnit: string, fallback?: string): string {
  const us = units ?? [];
  const k = unitKey(supplierUnit);
  const same = k ? us.find((u) => unitKey(u.unit) === k) : undefined;
  if (same) return same.unit;
  if (fallback && us.some((u) => u.unit === fallback)) return fallback;
  if (k) return '';
  return (us.find((u) => u.isPurchaseDefault) ?? us.find((u) => u.ratio === 1) ?? us[0])?.unit ?? '';
}

/** Nhận diện một dòng hoá đơn. Có mã chắc chắn → sku + unit; không → chỉ gợi ý (candidates), sku = null. */
export function matchLine(line: Pick<InvoiceLine, 'supplierSku' | 'supplierName' | 'supplierUnit'>, src: MatchSources, maxCandidates = 5): Pick<InvoiceLine, 'sku' | 'unit' | 'matchSource' | 'candidates'> {
  const ns = line.supplierSku.trim().toLowerCase(), nk = nameKey(line.supplierName), uk = unitKey(line.supplierUnit);
  const pick = (sku: string, unit: string | undefined, source: MatchSource) => ({ sku, unit: unit || unitFor(src.units[sku], line.supplierUnit), matchSource: source, candidates: [] as MatchCandidate[] });
  // 1. Đã học: mã NCC (cùng ĐVT trước), rồi tên (cùng ĐVT trước).
  const byAlias = (f: (a: MatchSources['aliases'][number]) => boolean) => {
    const list = src.aliases.filter(f);
    return list.find((a) => unitKey(a.supplierUnit) === uk) ?? list.find((a) => !a.supplierUnit);
  };
  const a1 = ns ? byAlias((a) => a.supplierSku.trim().toLowerCase() === ns) : undefined;
  if (a1) return pick(a1.sku, a1.unit, 'alias');
  const a2 = nk ? byAlias((a) => !!a.supplierName && nameKey(a.supplierName) === nk) : undefined;
  if (a2) return pick(a2.sku, a2.unit, 'alias');
  // 2. Khai mặt hàng của NCC.
  const d1 = ns ? src.declared.filter((d) => (d.supplierSku ?? '').trim().toLowerCase() === ns) : [];
  const d2 = !d1.length && nk ? src.declared.filter((d) => d.supplierName && nameKey(d.supplierName) === nk) : [];
  const dl = d1.length ? d1 : d2;
  if (dl.length && new Set(dl.map((d) => d.sku)).size === 1) {
    const sku = dl[0]!.sku;
    const sameUnit = dl.find((d) => unitKey(d.unit) === uk);
    return pick(sku, sameUnit?.unit ?? unitFor(src.units[sku], line.supplierUnit, dl[0]!.unit), 'declared');
  }
  // 3. NCC ghi đúng mã của mình.
  const own = ns ? src.products.find((p) => p.sku.toLowerCase() === ns) : undefined;
  if (own) return pick(own.sku, undefined, 'own_sku');
  // Gợi ý: so tên NCC ghi với tên hàng của mình + tên NCC đã khai / đã học (mặt hàng của NCC này được cộng điểm).
  const supplierSkus = new Set([...src.declared.map((d) => d.sku), ...src.aliases.map((a) => a.sku)]);
  const nameOf = new Map(src.products.map((p) => [p.sku, p.name]));
  const best = new Map<string, MatchCandidate>();
  const consider = (sku: string, text: string, why: string, bonus: number) => {
    if (!text || !nameOf.has(sku)) return;
    const s = Math.min(1, nameScore(line.supplierName, text) + bonus);
    if (s < 0.3) return;
    const cur = best.get(sku);
    if (!cur || s > cur.score) best.set(sku, { sku, name: nameOf.get(sku)!, unit: unitFor(src.units[sku], line.supplierUnit), score: Math.round(s * 100) / 100, why });
  };
  for (const d of src.declared) consider(d.sku, d.supplierName ?? '', 'giống tên hàng NCC đã khai', 0.05);
  for (const a of src.aliases) consider(a.sku, a.supplierName, 'giống cách ghi đã học', 0.05);
  for (const p of src.products) consider(p.sku, p.name, supplierSkus.has(p.sku) ? 'giống tên — mặt hàng NCC này có bán' : 'giống tên hàng', supplierSkus.has(p.sku) ? 0.08 : 0);
  const candidates = [...best.values()].sort((x, y) => y.score - x.score || x.sku.localeCompare(y.sku)).slice(0, maxCandidates);
  return { sku: null, unit: null, matchSource: 'none', candidates };
}
