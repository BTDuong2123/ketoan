/** Phần tính toán của DataGrid (không dính giao diện): lấy giá trị ô, so khớp ô lọc, sắp xếp, nhớ bố cục cột. */
import { date as fmtDate, money } from '@/lib/format';
import type { ColType, Column } from './data-grid-types';

export const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
export const isNumeric = (t?: ColType) => t === 'number' || t === 'money' || t === 'qty';
export const qtyFmt = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 });

export function valueOf<T>(c: Column<T>, r: T): string | number | null | undefined {
  const v = c.value ? c.value(r) : (r as Record<string, unknown>)[c.key] as string | number | boolean | null | undefined;
  if (c.type === 'check') return v ? 1 : 0;
  return v as string | number | null | undefined;
}

/** Điều kiện lọc của một ô lọc → hàm kiểm tra. */
export function matcher(text: string, type?: ColType): (v: string | number | null | undefined) => boolean {
  const q = text.trim();
  if (!q) return () => true;
  if (isNumeric(type)) {
    const num = (s: string) => Number(s.replace(/\./g, '').replace(/,/g, '.').replace(/\s/g, ''));
    const range = q.match(/^(-?[\d.,]+)\s*\.\.\s*(-?[\d.,]+)$/);
    if (range) { const a = num(range[1]!); const b = num(range[2]!); return (v) => Number(v ?? 0) >= a && Number(v ?? 0) <= b; }
    const op = q.match(/^(>=|<=|<>|!=|>|<|=)\s*(-?[\d.,]+)$/);
    if (op) {
      const n = num(op[2]!);
      return (v) => {
        const x = Number(v ?? 0);
        switch (op[1]) { case '>': return x > n; case '<': return x < n; case '>=': return x >= n; case '<=': return x <= n; case '=': return x === n; default: return x !== n; }
      };
    }
    const digits = q.replace(/[.\s]/g, '');
    return (v) => String(Math.abs(Number(v ?? 0))).replace('.', ',').includes(digits.replace(/^-/, '')) || money(Number(v ?? 0)).includes(q);
  }
  const f = fold(q);
  if (type === 'check') {
    if (['1', 'x', 'c', 'co', 'true'].includes(f)) return (v) => Boolean(v);
    if (['0', 'k', 'khong', 'false'].includes(f)) return (v) => !v;
    return () => true;
  }
  if (type === 'date') return (v) => fold(fmtDate(String(v ?? ''))).includes(f) || String(v ?? '').includes(q);
  return (v) => fold(String(v ?? '')).includes(f);
}

/** Chữ hiện trên ô (dùng cho danh sách lọc nhanh). */
export function textOf<T>(c: Column<T>, r: T): string {
  const v = valueOf(c, r);
  if (c.type === 'check') return v ? 'Có' : 'Không';
  if (v === null || v === undefined || v === '') return '';
  if (c.type === 'date') return fmtDate(String(v));
  if (c.type === 'money') return money(Number(v));
  if (c.type === 'number') return Number(v).toLocaleString('vi-VN');
  if (c.type === 'qty') return qtyFmt.format(Number(v));
  return String(v);
}

export function headerTitle<T>(c: Column<T>): string {
  return c.title ?? (typeof c.header === 'string' ? c.header : c.key);
}

export function compare(a: string | number | null | undefined, b: string | number | null | undefined, numeric: boolean): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (numeric) return Number(a ?? 0) - Number(b ?? 0);
  return String(a ?? '').localeCompare(String(b ?? ''), 'vi', { numeric: true, sensitivity: 'base' });
}

export interface Saved { widths: Record<string, number>; hidden: string[] }

export const loadSaved = (key?: string): Saved => {
  if (!key) return { widths: {}, hidden: [] };
  try { return { widths: {}, hidden: [], ...JSON.parse(localStorage.getItem(`ketoan.grid.${key}`) ?? '{}') }; } catch { return { widths: {}, hidden: [] }; }
};
