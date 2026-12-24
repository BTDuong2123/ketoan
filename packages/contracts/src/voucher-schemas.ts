/** Phiếu nhập tay: loại phiếu, dòng định khoản. */
import { z } from 'zod';

export const VOUCHER_TYPES = ['receipt', 'payment', 'bank_receipt', 'bank_payment', 'manual'] as const;

export const voucherLineSchema = z.object({
  debitAccount: z.string().trim().min(3).max(20),
  creditAccount: z.string().trim().min(3).max(20),
  amount: z.number().finite().positive('Số tiền phải lớn hơn 0'),
  description: z.string().trim().max(500).default(''),
  /** Đối tượng của riêng dòng này; để trống thì dùng đối tượng chung của phiếu. */
  partnerCode: z.string().trim().max(64).optional(),
  /** Đối tượng riêng của bên Có (cấn trừ / chuyển nợ giữa hai đối tượng); trống = như bên Nợ. */
  creditPartnerCode: z.string().trim().max(64).optional(),

  // --- Chiều phân tích (mã ở các danh mục Khoản mục, Bộ phận, Hợp đồng). Bắt buộc khi tài khoản có bật theo dõi.
  costItem: z.string().trim().max(64).optional(),
  department: z.string().trim().max(64).optional(),
  contract: z.string().trim().max(64).optional(),
  /** Nhân viên phụ trách khoản tiền / công nợ (mã ở danh mục Nhân viên). */
  employee: z.string().trim().max(64).optional(),
  /** Vụ việc, dự án, nguồn vốn (mã ở các danh mục tương ứng). */
  case: z.string().trim().max(64).optional(),
  project: z.string().trim().max(64).optional(),
  capitalSource: z.string().trim().max(64).optional(),
  /** Mã chỉ tiêu lưu chuyển tiền tệ (01, 02…) của dòng tiền; chỉ dùng khi tài khoản tiền có theo dõi dòng tiền. */
  cashflowCode: z.string().trim().max(16).optional(),

  // --- Thuế GTGT của dòng (ví dụ phiếu chi mua dịch vụ có hoá đơn). `amount` là tiền CHƯA thuế.
  /** Mã loại thuế (V10, V08… cho thuế đầu vào; R10… cho thuế đầu ra). */
  taxCode: z.string().trim().max(16).optional(),
  taxAmount: z.number().finite().min(0).default(0),
  invoiceNo: z.string().trim().max(32).optional(),
  invoiceSerial: z.string().trim().max(32).optional(),
  invoiceForm: z.string().trim().max(32).optional(),
  invoiceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  /** Tên và mã số thuế của đơn vị trên hoá đơn (người bán với thuế đầu vào). */
  invoicePartnerName: z.string().trim().max(255).optional(),
  invoicePartnerTaxCode: z.string().trim().max(32).optional(),

  // --- Chứng từ còn nợ mà dòng này thanh toán (chọn ở nút "Tìm chứng từ" của phiếu thu / chi).
  /** id khoản công nợ (/api/v1/debt-items); số tiền của dòng là số trả cho khoản đó. */
  settleItemId: z.string().regex(/^[1-9][0-9]*$/).optional(),
  /** Số hoá đơn, ngày, tổng tiền, số còn nợ của chứng từ tại lúc chọn (để hiện lại trên phiếu). */
  settleDocNo: z.string().trim().max(64).optional(),
  settleDocDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  settleTotal: z.number().finite().optional(),
  settleRemaining: z.number().finite().optional(),

  // --- Phiếu kế toán nhập theo kiểu "dòng chính + tài khoản đối ứng": các cặp cùng `group` thuộc một dòng chính;
  // `mainSide` là phía của tài khoản dòng chính (debit: dòng chính ghi Nợ, các tài khoản đối ứng ghi Có).
  group: z.number().int().min(0).optional(),
  mainSide: z.enum(['debit', 'credit']).optional(),
});
