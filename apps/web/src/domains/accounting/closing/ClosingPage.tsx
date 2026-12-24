/**
 * Kết chuyển lãi lỗ cuối kỳ — làm theo màn phần mềm cũ (CtrlClosingEntryList, frmClosingEntry2, frmViewClosingEntry,
 * FrmClosingEntryCatalogueList, frmClosingEntryCatalogue).
 *  - Danh sách phiếu kết chuyển: bảng lọc Từ ngày / Đến ngày / Tìm kiếm; thanh nút Thêm · Xem · Xóa · Nạp · Bút toán kết chuyển
 *    mẫu · Xuất; lưới Kỳ kế toán, Ngày tạo, Số phiếu chuyển, Chi nhánh, User, Diễn giải, Chọn (tích để Xóa nhiều phiếu).
 *  - Thêm (Kết chuyển lãi/lỗ): Năm, Kỳ kế toán, Chi nhánh kết chuyển (tích chọn), lưới danh mục bút toán kết chuyển, nút Kết chuyển.
 *    Kết chuyển lại một kỳ đã kết chuyển: bút toán cũ được đảo bằng ghi số âm rồi ghi bút toán mới.
 *  - Xem (Thông tin bút toán kết chuyển): Kỳ kế toán, Chi nhánh, UserID, Ngày lập phiếu; lưới bút toán; Xuất Excel.
 *  - Xóa: huỷ phiếu (đảo bút toán kết chuyển; sổ cái chỉ thêm, không xoá dòng).
 *  - Bút toán kết chuyển mẫu (Danh mục bút toán kết chuyển): Thêm · Sửa · Xóa · Nạp · Xuất; form Thông tin bút toán kết chuyển.
 * Thêm của ketoan: cột Tình trạng (cần kết chuyển lại, còn số dư), Nguồn kết chuyển, lịch sử phiên bản danh mục, Lợi nhuận năm trước.
 */
import { PageHeader } from '@/components/PageHeader';
import type { StaleReason, Residual } from './closing-common';
import { ClosingList } from './ClosingList';

interface PreviewLine { debitAccount: string; creditAccount: string; amount: number; description: string }
interface Preview { branchCode: string; branchName: string; lines: PreviewLine[]; total: number; profit: number | null; alreadyClosed: boolean; staleReasons: StaleReason[]; blockers: string[]; residuals: Residual[] }

export function ClosingPage() {
  return (
    <>
      <PageHeader title="Kết chuyển lãi/lỗ" code="ACC6" subtitle="Chuyển doanh thu, chi phí trong kỳ sang tài khoản xác định kết quả và lợi nhuận" helpKey="closing-entries" />
      <ClosingList />
    </>
  );
}
