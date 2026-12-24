/**
 * Kết chuyển lãi lỗ cuối kỳ.
 *
 * Mỗi (chi nhánh, kỳ tháng) có MỘT chứng từ kết chuyển (docKey = closing:<chi nhánh>:<YYYY-MM>;
 * khoá cũ: closing:<internal|tax>:<chi nhánh>:<YYYY-MM>, gặp thì đảo bút toán và huỷ),
 * sinh một bút toán loại 'closing' ghi ngày cuối kỳ. Kết chuyển lại: bút toán cũ được đảo bằng ghi số âm
 * rồi ghi bút toán mới (không cần xoá tay).
 *
 * Cách tính (theo danh sách bút toán kết chuyển mẫu, chạy THEO THỨ TỰ):
 *   1. Lấy phát sinh Nợ, Có trong kỳ của từng tài khoản chi tiết — KHÔNG tính các bút toán kết chuyển.
 *   2. Với từng bút toán mẫu: gom các tài khoản có số bắt đầu bằng "từ tài khoản", kể cả số vừa sinh
 *      ở các bước trước (nhờ vậy giảm trừ doanh thu về 511 trước, rồi 511 mới sang 911 theo số thuần):
 *        - kiểu Nợ    : Nợ đích / Có nguồn = Nợ − Có
 *        - kiểu Có    : Nợ nguồn / Có đích = Có − Nợ
 *        - kiểu số dư : Có − Nợ > 0 → Nợ nguồn / Có đích; ngược lại Nợ đích / Có nguồn (trị tuyệt đối)
 *      Kết quả âm (tài khoản dư ngược chiều) thì đổi bên thay vì ghi số âm.
 *   3. Không sinh dòng nào thì không ghi gì (và huỷ chứng từ kết chuyển cũ nếu có).
 *
 * Kiểm soát:
 *   - Bộ quy tắc được kiểm tra khi lưu và khi chạy (validateRules): chỉ kết chuyển từ loại 5–8, 154, 911; đích chỉ là
 *     154, 155, 5xx, 632x, 911, 421x; bước đổ vào nguồn của bước khác phải chạy trước; đúng một bước 911 → 421x chạy sau cùng.
 *   - Mỗi lần lưu bộ quy tắc khác bộ đang dùng thêm một phiên bản (closing_rule_versions); chứng từ kết chuyển chụp
 *     lại bộ quy tắc, số phiên bản, dấu vân tay số liệu nguồn (sources) để truy vết và phát hiện kết chuyển lỗi thời.
 *   - Kết chuyển tuần tự: tháng trước (cùng năm) còn số doanh thu, chi phí chưa kết chuyển thì không kết chuyển tháng sau.
 *   - Sau khi ghi: 911 phải hết số dư (không thì huỷ cả lần chạy); loại 5–8 còn số dư thì báo (residuals).
 *
 * Kỳ đã khoá cho loại chứng từ "Kết chuyển" thì không kết chuyển, không huỷ được.
 */
import { closingRulesApi } from './closing-rules.js';
import { closingRuns } from './closing-run.js';
import { closingHistory } from './closing-history.js';

export { DEFAULT_CLOSING_RULES, isProfitLossAccount, orderRules, hashRules, validateRules, closingRulesApi, type RuleCheck } from './closing-rules.js';
export { type ClosingLine, type ClosingResidual, type ClosingSources, type StaleReason, type ClosingPreview, type ClosingRunResult } from './closing-compute.js';
export { closingRuns } from './closing-run.js';
export { closingHistory } from './closing-history.js';

export const closingService = { ...closingRulesApi, ...closingRuns, ...closingHistory };
