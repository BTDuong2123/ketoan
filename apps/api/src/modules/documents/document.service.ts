/**
 * Nhận và xử lý chứng từ gốc.
 *
 * Luồng ingest():
 *   1. Kiểm khuôn dữ liệu (zod) và kiểm tổng tiền khớp các dòng.
 *   2. Tìm chi nhánh; tạo/cập nhật đối tượng (không có thì dùng "Khách lẻ").
 *   3. Trong MỘT giao dịch:
 *        - khoá dòng chứng từ theo docKey;
 *        - cùng phiên bản và đã ghi sổ → trả "unchanged" (gửi lại không ghi trùng);
 *        - phiên bản cũ hơn bản đang có → từ chối;
 *        - có bút toán cũ → ghi bút toán đảo; lưu phiên bản cũ vào lịch sử;
 *        - định khoản, ghi sổ từng bộ sổ, ghi sổ hoá đơn, đánh dấu "posted".
 *   4. Định khoản lỗi (thiếu cấu hình, kỳ khoá…) → giao dịch huỷ hết, rồi lưu chứng từ ở
 *      trạng thái "error" kèm lý do để kế toán sửa cấu hình và bấm "Ghi sổ lại".
 */
import { documentIngest } from './document-ingest.js';
import { cashTransfers } from './cash-transfers.js';
import { documentCancel } from './document-cancel.js';
import { documentQueries } from './document-queries.js';

export { RETAIL_PARTNER, RETAIL_SUPPLIER } from './document-context.js';
export { logPosting, postDocumentIn } from './document-posting.js';
export { documentQueries } from './document-queries.js';
export { documentIngest } from './document-ingest.js';
export { cashTransfers } from './cash-transfers.js';
export { documentCancel } from './document-cancel.js';

export const documentService = { ...documentIngest, ...cashTransfers, ...documentCancel, ...documentQueries };
