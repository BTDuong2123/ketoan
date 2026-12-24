/** Đối chiếu hoá đơn với phiếu nhập. */
import { ratioOf, type ProductUnit } from './gia-mua.js';
import { type InvoiceLine, type SupplierInvoice, r2, taxCodeOfRate } from './hoa-don-kieu.js';

/* ------------------------------------------------------------------ đối soát hoá đơn ↔ phiếu nhập */

export type ReconcileState = 'khop' | 'lech_sl' | 'lech_gia' | 'lech_thue' | 'thieu_tren_phieu' | 'thieu_tren_hd' | 'chua_nhan_dien';

export const RECONCILE_LABEL: Record<ReconcileState, string> = {
  khop: 'Khớp', lech_sl: 'Lệch số lượng', lech_gia: 'Lệch đơn giá', lech_thue: 'Lệch thuế suất',
  thieu_tren_phieu: 'Có trên HĐ, thiếu trên phiếu', thieu_tren_hd: 'Có trên phiếu, không có trên HĐ', chua_nhan_dien: 'Dòng HĐ chưa nhận diện mã',
};

export interface ReceiptLineLite { sku: string; unit: string; qty: number; beforeTax: number; taxRate: number | null; gift: boolean; name?: string }

export interface ReconcileRow {
  sku: string; name: string; baseUnit: string;
  invQty: number; rcptQty: number;
  /** Đơn giá chưa thuế sau CK theo ĐVT nhỏ nhất. */
  invPrice: number | null; rcptPrice: number | null;
  invAmount: number; rcptAmount: number;
  invTax: (number | null)[]; rcptTax: (number | null)[];
  states: ReconcileState[];
  nccNames: string[];
}

export interface ReconcileResult {
  rows: ReconcileRow[];
  unmatchedLines: Pick<InvoiceLine, 'lineNo' | 'nccSku' | 'nccName' | 'nccUnit' | 'qty' | 'amount'>[];
  invTotal: { beforeTax: number; tax: number; total: number };
  rcptTotal: { beforeTax: number; tax: number; total: number };
  ok: boolean;
  /** Câu tóm tắt các chỗ lệch (để hiện ở khung kiểm tra của phiếu nhập). */
  issues: string[];
}

/**
 * Đối soát theo từng mã (cả hàng tặng): SL quy ĐVT nhỏ nhất, đơn giá chưa thuế sau CK / ĐVT nhỏ nhất (lệch quá priceTol đồng),
 * thuế suất, tổng tiền (lệch quá totalTol đồng). Dòng HĐ chưa nhận diện mã → báo riêng.
 */
export function reconcileInvoice(inv: Pick<SupplierInvoice, 'lines' | 'totalBeforeTax' | 'totalTax' | 'total'>, rcpt: ReceiptLineLite[], units: Record<string, ProductUnit[]>, rcptTotal: { beforeTax: number; tax: number; total: number }, opts: { priceTol?: number; totalTol?: number; names?: Record<string, string> } = {}): ReconcileResult {
  const priceTol = opts.priceTol ?? 1, totalTol = opts.totalTol ?? 10;
  const base = (sku: string, unit: string) => ratioOf(units[sku] ?? [], unit) || 1;
  const baseUnit = (sku: string) => (units[sku] ?? []).find((u) => u.ratio === 1)?.unit ?? '';
  const map = new Map<string, ReconcileRow>();
  const row = (sku: string) => {
    let r = map.get(sku);
    if (!r) { r = { sku, name: opts.names?.[sku] ?? '', baseUnit: baseUnit(sku), invQty: 0, rcptQty: 0, invPrice: null, rcptPrice: null, invAmount: 0, rcptAmount: 0, invTax: [], rcptTax: [], states: [], nccNames: [] }; map.set(sku, r); }
    return r;
  };
  const unmatchedLines: ReconcileResult['unmatchedLines'] = [];
  for (const l of inv.lines) {
    if (!l.sku) { unmatchedLines.push({ lineNo: l.lineNo, nccSku: l.nccSku, nccName: l.nccName, nccUnit: l.nccUnit, qty: l.qty, amount: l.amount }); continue; }
    const r = row(l.sku);
    r.invQty += l.qty * base(l.sku, l.unit ?? '');
    r.invAmount += l.amount;
    if (!l.isGift && !r.invTax.includes(l.taxRate)) r.invTax.push(l.taxRate);
    if (l.nccName && !r.nccNames.includes(l.nccName)) r.nccNames.push(l.nccName);
  }
  for (const l of rcpt) {
    if (!l.sku) continue;
    const r = row(l.sku);
    if (!r.name && l.name) r.name = l.name;
    r.rcptQty += l.qty * base(l.sku, l.unit);
    r.rcptAmount += l.beforeTax;
    if (!l.gift && !r.rcptTax.includes(l.taxRate)) r.rcptTax.push(l.taxRate);
  }
  const issues: string[] = [];
  const q = (x: number) => x.toLocaleString('vi-VN', { maximumFractionDigits: 2 });
  for (const r of map.values()) {
    r.invQty = r2(r.invQty); r.rcptQty = r2(r.rcptQty); r.invAmount = r2(r.invAmount); r.rcptAmount = r2(r.rcptAmount);
    r.invPrice = r.invQty ? r2(r.invAmount / r.invQty) : null;
    r.rcptPrice = r.rcptQty ? r2(r.rcptAmount / r.rcptQty) : null;
    if (!r.rcptQty && r.invQty) r.states.push('thieu_tren_phieu');
    else if (!r.invQty && r.rcptQty) r.states.push('thieu_tren_hd');
    else {
      if (Math.abs(r.invQty - r.rcptQty) > 1e-6) r.states.push('lech_sl');
      if (r.invPrice !== null && r.rcptPrice !== null && Math.abs(r.invPrice - r.rcptPrice) > priceTol && Math.abs(r.invAmount - r.rcptAmount) > totalTol) r.states.push('lech_gia');
      const t = (x: (number | null)[]) => x.map((v) => (v === null ? 'KCT' : String(v))).sort().join(',');
      if (r.invTax.length && r.rcptTax.length && t(r.invTax) !== t(r.rcptTax)) r.states.push('lech_thue');
    }
    if (!r.states.length) r.states.push('khop');
    const u = r.baseUnit ? ` ${r.baseUnit}` : '';
    if (r.states.includes('thieu_tren_phieu')) issues.push(`${r.sku}: HĐ có ${q(r.invQty)}${u}, phiếu không có`);
    if (r.states.includes('thieu_tren_hd')) issues.push(`${r.sku}: phiếu có ${q(r.rcptQty)}${u}, HĐ không có`);
    if (r.states.includes('lech_sl')) issues.push(`${r.sku}: SL HĐ ${q(r.invQty)}${u} / phiếu ${q(r.rcptQty)}${u}`);
    if (r.states.includes('lech_gia')) issues.push(`${r.sku}: giá chưa thuế HĐ ${q(r.invPrice!)} / phiếu ${q(r.rcptPrice!)} mỗi${u || ' ĐVT'}`);
    if (r.states.includes('lech_thue')) issues.push(`${r.sku}: thuế suất HĐ ${r.invTax.map((v) => (v === null ? 'KCT' : `${v}%`)).join(', ')} / phiếu ${r.rcptTax.map((v) => (v === null ? 'KCT' : `${v}%`)).join(', ')}`);
  }
  if (unmatchedLines.length) issues.push(`${unmatchedLines.length} dòng HĐ chưa nhận diện mã: ${unmatchedLines.slice(0, 3).map((l) => l.nccName || l.nccSku).join('; ')}${unmatchedLines.length > 3 ? '…' : ''}`);
  const invTotal = { beforeTax: r2(inv.totalBeforeTax), tax: r2(inv.totalTax), total: r2(inv.total) };
  if (Math.abs(invTotal.total - rcptTotal.total) > totalTol) issues.push(`Tổng thanh toán HĐ ${q(invTotal.total)} / phiếu ${q(rcptTotal.total)} (lệch ${q(r2(invTotal.total - rcptTotal.total))})`);
  else if (Math.abs(invTotal.tax - rcptTotal.tax) > totalTol) issues.push(`Tiền thuế HĐ ${q(invTotal.tax)} / phiếu ${q(rcptTotal.tax)}`);
  const rows = [...map.values()].sort((a, b) => Number(a.states.includes('khop')) - Number(b.states.includes('khop')) || a.sku.localeCompare(b.sku));
  return { rows, unmatchedLines, invTotal, rcptTotal, ok: !issues.length, issues };
}

/** Dòng phiếu nhập lập từ hoá đơn NCC (mọi dòng đã nhận diện mã): giá chưa thuế, thuế theo hoá đơn, hàng tặng → dòng quà. */
export function linesFromInvoice(inv: Pick<SupplierInvoice, 'lines'>, names: Record<string, string> = {}): { sku: string; name: string; unit: string; qty: number; price: number; discountAmt?: number; taxCode: string; gift: boolean; nccSku: string; nccName: string }[] {
  return inv.lines.filter((l) => l.sku).map((l) => ({
    sku: l.sku!, name: names[l.sku!] ?? l.nccName, unit: l.unit ?? l.nccUnit, qty: l.qty, price: l.isGift ? 0 : l.price,
    ...(l.discountAmount && !l.isGift ? { discountAmt: l.discountAmount } : {}), taxCode: taxCodeOfRate(l.taxRate), gift: l.isGift, nccSku: l.nccSku, nccName: l.nccName,
  }));
}
