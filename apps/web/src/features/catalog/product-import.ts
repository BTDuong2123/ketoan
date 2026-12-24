/** Nhập mặt hàng từ Excel: cột, gọi máy chủ, tệp mẫu. */
import { api } from '@/lib/api';
import { type ImportColumn } from '@/components/ExcelImport';

/** Nhập Excel mặt hàng (DM10): cột theo tiêu đề; nhóm / ngành / nhãn / loại ghi mã hoặc tên trong danh mục. */
export const IMPORT_COLS: ImportColumn[] = [
  { key: 'sku', header: 'Mã hàng' }, { key: 'name', header: 'Tên hàng' }, { key: 'unit', header: 'ĐVT' },
  { key: 'groupCode', header: 'Nhóm hàng' }, { key: 'industryCode', header: 'Ngành hàng' }, { key: 'brandCode', header: 'Nhãn hàng' }, { key: 'typeCode', header: 'Loại hàng' },
  { key: 'postingGroupCode', header: 'Nhóm hạch toán' }, { key: 'taxOutCode', header: 'Mã VAT ra' }, { key: 'taxInCode', header: 'Mã VAT vào' },
  { key: 'note', header: 'Ghi chú' }, { key: 'isActive', header: 'Theo dõi' },
];

interface ImportOut { created: number; updated: number; failed: number; rows: { row: number; sku: string; action: 'create' | 'update' | 'error'; errors: string[]; values: Record<string, string>; before?: Record<string, string> }[] }

export const importCall = (rows: Record<string, string>[], dryRun: boolean) => api.post<ImportOut>('/api/v1/catalog/products/import', {
  dryRun, rows: rows.map(({ _row, ...r }) => ({ ...r, row: Number(_row), sku: r.sku ?? '' })),
});

export const importErrors = (o: ImportOut) => o.rows.flatMap((r) => r.errors.map((text) => ({ row: r.row, key: r.sku, text })));

/** File mẫu: dòng tiêu đề + 2 dòng ví dụ, sheet "Hướng dẫn" ghi cách điền. */
export async function downloadImportTemplate() {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([
    IMPORT_COLS.map((c) => c.header),
    ['MAU-001', 'Sữa bột mẫu 400g', 'Hộp', '', '', '', '', '', '', '', 'Dòng ví dụ — xoá trước khi nhập', 'Có'],
    ['MAU-002', 'Khăn ướt mẫu 80 tờ', 'Gói', '', '', '', '', '', '', '', '', 'Có'],
  ]);
  ws['!cols'] = IMPORT_COLS.map((c) => ({ wch: c.key === 'name' || c.key === 'note' ? 32 : 14 }));
  XLSX.utils.book_append_sheet(wb, ws, 'Mặt hàng');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ['Cột', 'Cách điền'],
    ['Mã hàng', 'Bắt buộc, không có khoảng trắng. Mã đã có → cập nhật; mã chưa có → thêm mới.'],
    ['Tên hàng, ĐVT', 'Bắt buộc với mặt hàng mới. Mặt hàng đã có: để trống = giữ nguyên; ĐVT không đổi qua Excel (đổi ở form mặt hàng).'],
    ['Nhóm / Ngành / Nhãn / Loại hàng', 'Ghi mã hoặc đúng tên đã có trong danh mục phân loại. Để trống = giữ nguyên.'],
    ['Nhóm hạch toán, Mã VAT ra / vào', 'Mã đã có trong hệ thống. Để trống = giữ nguyên (mặt hàng mới: nhóm mặc định).'],
    ['Theo dõi', 'Có / Không. Để trống = giữ nguyên (mặt hàng mới: Có).'],
    ['', 'Bấm Nhập Excel: phần mềm kiểm tra từng dòng và liệt kê dòng lỗi TRƯỚC khi ghi; bấm Ghi thì chỉ ghi dòng đúng.'],
  ]), 'Hướng dẫn');
  XLSX.writeFile(wb, 'mau-nhap-mat-hang.xlsx');
}
