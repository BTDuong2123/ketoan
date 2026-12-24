/**
 * Ô CSV an toàn, dùng chung cho API và giao diện. Chữ bắt đầu bằng = + - @ bị Excel hiểu là công thức (tên khách "=HYPERLINK(…)"
 * sẽ chạy trên máy người mở tệp) → thêm nháy đơn phía trước. Số (kể cả số âm) giữ nguyên.
 */
export function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? '' : String(v);
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s) && !/^[+-]?[\d.,]+%?$/.test(s)) s = `'${s}`;
  return /[",\r\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Nội dung tệp CSV (có dấu BOM để Excel đọc đúng tiếng Việt). */
export const toCsv = (header: string[], rows: unknown[][]): string => '\uFEFF' + [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');
