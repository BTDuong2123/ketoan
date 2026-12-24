/** Đọc đơn đặt hàng từ bảng tính. */
import { type LineType, type PDoc, type PLine, type Policy } from './engine.js';
import { autoLineType } from './sku-codes.js';
import { n, key } from './order-common.js';

/* ------------------------------------------------------------------ nhập Excel */

/** Tên cột chấp nhận (không phân biệt hoa thường, dấu) → trường. Đúng dạng file xuất phiếu nhập / bảng kê của NCC. */
const COLS: [keyof ImportRow, string[]][] = [
  ['partnerCode', ['ma ncc', 'ma nha cung cap', 'ncc']],
  ['sku', ['ma hang', 'ma sp', 'ma san pham', 'sku', 'ma vt']],
  ['name', ['ten hang', 'ten san pham', 'ten sp']],
  ['unit', ['dvt', 'don vi tinh', 'dvcb']],
  ['qty', ['so luong', 'sl', 'so luong cua dvcb']],
  ['price', ['don gia', 'gia', 'don gia chua thue']],
  ['discountPct', ['ck(%)', 'ck (%)', 'ck %', 'chiet khau (%)', 'ck']],
  ['invoiceNo', ['so hd', 'so hoa don', 'hd']],
  ['lotNo', ['lotno', 'so lo', 'lo']],
  ['expDate', ['expdate', 'han dung', 'han su dung', 'hsd']],
  ['branchCode', ['chi nhanh', 'ma chi nhanh']],
  ['warehouseCode', ['ma kho', 'phan kho', 'kho', 'kho nhan', 'giao tai kho']],
  ['date', ['ngay', 'ngay hd', 'ngay chung tu']],
  ['note', ['ghi chu', 'dien giai']],
];

export interface ImportRow { partnerCode?: string; sku: string; name?: string; unit?: string; qty: number; price: number; discountPct?: number; invoiceNo?: string; lotNo?: string; expDate?: string; branchCode?: string; /** Phân kho (không bắt buộc): trống = kho mặc định của chi nhánh. */ warehouseCode?: string; date?: string; note?: string }
export interface ImportResult { rows: (ImportRow & { row: number; error?: string })[]; columns: Record<string, string>; missing: string[] }
const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/\s+/g, ' ').trim();

/** Ngày Excel (số sê-ri, dd/mm/yyyy, m/d/yyyy h:mm, yyyy-mm-dd) → yyyy-mm-dd. */
export function excelDate(v: unknown): string | undefined {
  if (v === null || v === undefined || v === '') return undefined;
  if (typeof v === 'number' && v > 20000 && v < 80000) return new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86_400_000).toISOString().slice(0, 10);
  const s = String(v).trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (m) return `${m[1]}-${m[2]!.padStart(2, '0')}-${m[3]!.padStart(2, '0')}`;
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/.exec(s);
  if (m) {
    // Phần nào > 12 là ngày; không phân biệt được thì theo kiểu Việt Nam dd/mm.
    const [a, b] = [Number(m[1]), Number(m[2])];
    const [d, mo] = b > 12 && a <= 12 ? [b, a] : [a, b];
    return `${m[3]}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }
  return undefined;
}

/** Đọc bảng (mảng các dòng, dòng tiêu đề là dòng đầu có cột "Mã hàng"). */
export function importRows(table: unknown[][]): ImportResult {
  const headerAt = table.findIndex((r) => r.some((c) => ['ma hang', 'ma sp', 'sku'].includes(plain(String(c ?? '')))));
  if (headerAt < 0) return { rows: [], columns: {}, missing: ['Mã hàng'] };
  const header = table[headerAt]!.map((c) => plain(String(c ?? '')));
  const idx: Partial<Record<keyof ImportRow, number>> = {};
  const columns: Record<string, string> = {};
  for (const [field, names] of COLS) {
    const i = header.findIndex((h) => names.includes(h));
    if (i >= 0) { idx[field] = i; columns[field] = String(table[headerAt]![i]); }
  }
  const missing = (['sku', 'qty'] as const).filter((f) => idx[f] === undefined).map((f) => (f === 'sku' ? 'Mã hàng' : 'Số lượng'));
  const rows: ImportResult['rows'] = [];
  table.slice(headerAt + 1).forEach((r, i) => {
    const get = (f: keyof ImportRow) => (idx[f] === undefined ? undefined : r[idx[f]!]);
    const sku = String(get('sku') ?? '').trim();
    if (!sku) return;
    const row = {
      row: headerAt + i + 2, sku, partnerCode: String(get('partnerCode') ?? '').trim() || undefined, name: String(get('name') ?? '').trim() || undefined,
      unit: String(get('unit') ?? '').trim() || undefined, qty: n(get('qty')), price: n(get('price')), discountPct: get('discountPct') === undefined || get('discountPct') === '' ? undefined : n(get('discountPct')),
      invoiceNo: String(get('invoiceNo') ?? '').trim() || undefined, lotNo: String(get('lotNo') ?? '').trim() || undefined, expDate: excelDate(get('expDate')),
      branchCode: String(get('branchCode') ?? '').trim() || undefined, warehouseCode: String(get('warehouseCode') ?? '').trim() || undefined, date: excelDate(get('date')), note: String(get('note') ?? '').trim() || undefined,
    };
    rows.push({ ...row, error: !(row.qty > 0) ? 'Số lượng phải > 0' : row.price < 0 ? 'Đơn giá âm' : undefined });
  });
  return { rows, columns, missing };
}

/** Gom dòng đã đọc thành phiếu nháp: theo NCC + chi nhánh + phân kho + số hoá đơn (phân kho trống = kho mặc định; đơn đặt: kho giao). Dòng giá 0 = hàng tặng (loại tự suy theo mã / chính sách). */
export function docsFromImport(rows: ImportRow[], opts: { kind: 'order' | 'receipt'; date: string; partnerCode?: string; branchCode?: string; priceIncludesVat: boolean; policies: Policy[]; taxOf: (sku: string) => string; nameOf: (sku: string) => { name: string; unit: string } | undefined }): PDoc[] {
  const groups = new Map<string, ImportRow[]>();
  for (const r of rows) {
    const k = [r.partnerCode || opts.partnerCode || '', r.branchCode || opts.branchCode || '', opts.kind === 'receipt' ? r.invoiceNo ?? '' : '', r.warehouseCode ?? ''].join('|');
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  return [...groups.entries()].map(([k, rs]) => {
    const [partnerCode, branchCode, invoiceNo, warehouse] = k.split('|') as [string, string, string, string];
    const date = rs.find((r) => r.date)?.date ?? opts.date;
    const ctx = { policies: opts.policies, date, partnerCode, branchCode };
    const lines: PLine[] = rs.map((r) => {
      const cat = opts.nameOf(r.sku);
      const lineType: LineType = autoLineType(r.sku, r.price, ctx);
      return { lineKey: key(), sku: r.sku, name: cat?.name ?? r.name ?? r.sku, unit: cat?.unit ?? r.unit ?? '', qty: r.qty, price: lineType === 'buy' ? r.price : 0, taxCode: opts.taxOf(r.sku), lineType, discountPct: lineType === 'buy' ? r.discountPct : undefined, lotNo: r.lotNo, expDate: r.expDate };
    });
    return {
      id: `new-${Date.now()}-${k}`, kind: opts.kind, status: 'draft', docNo: '', docDate: date, receivedDate: opts.kind === 'receipt' ? date : undefined, branchCode, partnerCode, priceIncludesVat: opts.priceIncludesVat,
      ...(warehouse ? (opts.kind === 'order' ? { deliveryWarehouse: warehouse } : { warehouseCode: warehouse }) : {}),
      ...(invoiceNo ? { invoice: { no: invoiceNo, date } } : {}), lines, note: `Nhập từ Excel (${rs.length} dòng)`,
    } as PDoc;
  });
}

/**
 * Đọc bảng Excel tổng quát theo tên cột (không phân biệt hoa thường, dấu): spec = [trường, các tên cột chấp nhận].
 * keepBlankKey: giữ cả dòng có dữ liệu mà trống cột khoá (để báo đỏ "thiếu mã"), mặc định bỏ.
 */
export function readTable<K extends string>(table: unknown[][], spec: [K, string[]][], keyField: K, opts: { keepBlankKey?: boolean } = {}): { rows: (Record<K, string> & { row: number })[]; columns: Partial<Record<K, string>>; missing: K[] } {
  const keyNames = spec.find((s) => s[0] === keyField)?.[1] ?? [];
  const headerAt = table.findIndex((r) => r.some((c) => keyNames.includes(plain(String(c ?? '')))));
  if (headerAt < 0) return { rows: [], columns: {}, missing: [keyField] };
  const header = table[headerAt]!.map((c) => plain(String(c ?? '')));
  const idx: Partial<Record<K, number>> = {}, columns: Partial<Record<K, string>> = {};
  for (const [f, names] of spec) { const i = header.findIndex((h) => names.includes(h)); if (i >= 0) { idx[f] = i; columns[f] = String(table[headerAt]![i]); } }
  const rows = table.slice(headerAt + 1).map((r, i) => {
    const o = { row: headerAt + i + 2 } as Record<K, string> & { row: number };
    for (const [f] of spec) (o as Record<string, unknown>)[f] = idx[f] === undefined ? '' : String(r[idx[f]!] ?? '').trim();
    return o;
  }).filter((o) => o[keyField] || (opts.keepBlankKey && spec.some(([f]) => o[f])));
  return { rows, columns, missing: idx[keyField] === undefined ? [keyField] : [] };
}
