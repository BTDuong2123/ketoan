/**
 * Tài sản cố định, công cụ dụng cụ, chi phí trả trước.
 *
 *  - Loại tài sản và thẻ tài sản: thêm, sửa, xoá (chỉ xoá được thẻ chưa trích tháng nào), nhập hàng loạt.
 *  - Phân bổ chi phí: một thẻ chia số trích cho nhiều dòng (tỷ lệ %, chi nhánh chịu chi phí, TK chi phí,
 *    khoản mục, bộ phận, hợp đồng). Không có dòng: dùng TK chi phí / khoản mục / bộ phận trên thẻ.
 *  - Sự kiện: đánh giá lại (đổi nguyên giá, giá trị tính khấu hao, luỹ kế, số tháng còn lại, mức tháng),
 *    điều chuyển (đổi chi nhánh, tháng điều chuyển chia số trích theo ngày cho hai nơi), kiểm kê.
 *    Sự kiện không tự ghi sổ cái: bút toán (nếu có) lập bằng phiếu kế toán.
 *  - run(): tính khấu hao / phân bổ một tháng, ghi sổ nhật ký chung mỗi chi nhánh một chứng từ
 *    "Khấu hao, phân bổ" (docKey depreciation:<chi nhánh>:<YYYY-MM>, ngày cuối tháng):
 *        Nợ TK chi phí (kèm khoản mục, bộ phận, hợp đồng)  /  Có TK hao mòn 214x hoặc chờ phân bổ 242x
 *    Kế toán sửa tay được số trích một tháng (kèm lý do).
 *    Tháng thiếu: tháng trước (sau mốc luỹ kế chuyển sổ) chưa trích mà lẽ ra có số. catchUp: tính lần lượt từng tháng
 *    thiếu và DỒN vào tháng đang tính; dòng trích của tháng ghi covers_from = tháng thiếu đầu tiên đã dồn, bút toán
 *    có dòng riêng "trích bổ sung". Tính lại tháng đó thì phần dồn được tính lại theo lựa chọn mới.
 *    Tính lại một tháng: bút toán cũ ghi số âm, số trích từng thẻ của tháng đó tính lại từ đầu.
 *  - register(): sổ tài sản / bảng tính khấu hao, phân bổ theo khoảng ngày.
 * Ghi tăng tài sản (Nợ 211 / Có 331, xuất CCDC dùng Nợ 242 / Có 153) và ghi giảm (Nợ 214, 811 / Có 211)
 * lập bằng phiếu kế toán; thẻ tài sản lo phần trích hằng tháng và lịch sử tài sản.
 */
import { assetCategories, assetCrud } from './asset-crud.js';
import { assetEvents } from './asset-events.js';
import { assetRuns } from './asset-run.js';

export { KIND_LABEL, EVENT_LABEL, AUDIT_RESULT, type AssetKind, type CategoryInput, type AllocationInput, type AssetInput, type EventInput } from './asset-types.js';
export { parsePeriod, calcOf, revaluationOf, buildRevaluations, type CalcRow } from './asset-calc.js';
export { assetCategories, assetCrud } from './asset-crud.js';
export { assetEvents } from './asset-events.js';
export { assetRuns } from './asset-run.js';

export const assetService = { ...assetCategories, ...assetCrud, ...assetEvents, ...assetRuns };
