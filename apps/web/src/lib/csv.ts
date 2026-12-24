/** Tải bảng dữ liệu đang có trên màn xuống thành tệp CSV. */
import { toCsv } from '@ketoan/contracts';

export function downloadCsv(fileName: string, header: string[], rows: unknown[][]): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([toCsv(header, rows)], { type: 'text/csv;charset=utf-8' }));
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(a.href);
}
