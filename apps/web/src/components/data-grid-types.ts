/** Kiểu khai báo cột và thuộc tính của DataGrid. */
import { type ReactNode } from 'react';

export type ColType = 'text' | 'code' | 'number' | 'money' | 'qty' | 'date' | 'check';

export interface Column<T> {
  key: string;
  header: ReactNode;
  /** Chữ dùng cho tiêu đề ở nút ẩn / hiện cột (khi header không phải chữ). */
  title?: string;
  /** Nhóm tiêu đề phía trên (hai tầng), ví dụ "Số dư đầu kỳ". Các cột liền nhau cùng band được gộp. */
  band?: string;
  type?: ColType;
  /** Giá trị dùng để lọc, sắp xếp, cộng tổng. Mặc định row[key]. */
  value?: (row: T) => string | number | boolean | null | undefined;
  /** Cách hiện ô; mặc định theo type. */
  render?: (row: T) => ReactNode;
  /** Cộng tổng ở dòng cuối (cột số). */
  sum?: boolean;
  /** Ô dòng tổng tự chọn (thay cho sum). */
  footer?: ReactNode | ((rows: T[]) => ReactNode);
  /** Số của dòng tổng tính theo cách riêng (thay cho cộng mọi dòng); dùng cả khi xuất Excel. */
  footerValue?: (rows: T[]) => number;
  width?: number;
  /** Ẩn sẵn (người dùng bật lại ở nút "Cột"). */
  hidden?: boolean;
  /** Không cho lọc / sắp xếp cột này. */
  noFilter?: boolean;
  noSort?: boolean;
  /** Ô đậm. */
  bold?: boolean | ((row: T) => boolean);
  /** Số 0 vẫn hiện (mặc định ô tiền 0 để trống). */
  showZero?: boolean;
  /** Lớp CSS của cột — gắn cho ô tiêu đề, ô dữ liệu và ô dòng tổng (tô màu cả cột). */
  className?: string;
}

export type RowKind = 'data' | 'group' | 'subtotal';

export interface DataGridProps<T> {
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T, index: number) => string;
  /** Khoá lưu độ rộng / ẩn hiện cột (mỗi bảng một khoá, ví dụ "so-quy"). */
  storageKey?: string;
  onRowClick?: (row: T) => void;
  rowKind?: (row: T) => RowKind;
  rowClassName?: (row: T) => string;
  /** Dòng tiêu đề nhóm hiện thành một ô kéo dài cả bảng với nội dung này (bỏ trống: hiện theo từng cột). */
  groupLabel?: (row: T) => ReactNode;
  /** Hiện dòng tổng; nhãn ở cột đầu. */
  footerLabel?: string | false;
  /** Dòng đứng trước dữ liệu, không bị lọc (ví dụ "Số dư đầu kỳ"). Trả về các ô theo key cột. */
  topRows?: { key: string; cells: Partial<Record<string, ReactNode>>; label?: ReactNode; className?: string }[];
  /** Dòng đứng sau dữ liệu trong phần tổng (ví dụ "Số dư cuối kỳ"). */
  bottomRows?: { key: string; cells: Partial<Record<string, ReactNode>>; label?: ReactNode }[];
  emptyText?: string;
  /** Chiều cao tối đa của vùng bảng (mặc định vừa màn hình). */
  maxHeight?: string;
  /** Ghi chú cạnh số dòng (ví dụ "lọc trong trang đang xem"). */
  note?: ReactNode;
  /** Tên tệp khi bấm "Xuất Excel" trên bảng (không cần đuôi). Mặc định theo storageKey. */
  exportName?: string;
  /** Dòng tiêu đề ghi ở đầu tệp Excel (ví dụ tên báo cáo và kỳ xem). */
  exportTitle?: string;
  /** Màn phân trang: xuất toàn bộ kết quả lọc của kỳ (không chỉ trang đang xem). Có thì nút "Xuất Excel" xuất cả kỳ. */
  onExportAll?: () => void;
  /** Bấm đúp một dòng (màn danh mục: mở form sửa). */
  onRowDoubleClick?: (row: T) => void;
  /** Báo dòng đang chọn (thanh nút Sửa / Xoá dùng). */
  onSelect?: (row: T | null) => void;
  /** Cho kéo cột vào ô nhóm để nhóm theo cột. */
  groupable?: boolean;
  /** Thanh nút ngoài bảng gọi "Xuất Excel". */
  exportRef?: { current: (() => void) | null };
  /** Các dòng dữ liệu đang hiện (sau lọc, sắp xếp) cho thao tác hàng loạt của trang. */
  viewRef?: { current: T[] };
  /** Lưới gọn trong form chi tiết: không thanh công cụ (số dòng, Xuất Excel, Cột), không hàng ô lọc, chữ và dòng nhỏ. */
  compact?: boolean;
}
