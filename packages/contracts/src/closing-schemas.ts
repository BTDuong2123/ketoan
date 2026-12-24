/** Kết chuyển, chốt năm. */
import { z } from 'zod';

/** Cách kết chuyển của một bút toán kết chuyển mẫu. */
export const CLOSING_MODES = {
  /** Kết chuyển bên Nợ (chi phí, giảm trừ): Nợ TK đích / Có TK nguồn = Nợ − Có trong kỳ. */
  DEBIT: 'debit',
  /** Kết chuyển bên Có (doanh thu, thu nhập): Nợ TK nguồn / Có TK đích = Có − Nợ trong kỳ. */
  CREDIT: 'credit',
  /** Theo số dư (lãi lỗ): bên nào lớn hơn thì chuyển phần chênh sang TK đích. */
  BALANCE: 'balance',
} as const;

export type ClosingMode = (typeof CLOSING_MODES)[keyof typeof CLOSING_MODES];

export const closingRuleSchema = z.object({
  seq: z.number().int().min(0).max(9999),
  fromAccount: z.string().trim().min(3).max(20).describe('Đầu số tài khoản nguồn (gồm mọi tài khoản con)'),
  toAccount: z.string().trim().min(3).max(20).describe('Tài khoản đích (tài khoản chi tiết)'),
  mode: z.enum(['debit', 'credit', 'balance']),
  description: z.string().trim().max(255).default(''),
  isActive: z.boolean().default(true),
  /** Lấy cả số dư đầu kỳ của tài khoản nguồn (dùng cho bước kết chuyển lãi lỗ 911 → 421). */
  includeOpening: z.boolean().default(false),
});

export type ClosingRule = z.infer<typeof closingRuleSchema>;

export const closingRunSchema = z.object({
  /** Kỳ kết chuyển, dạng YYYY-MM. */
  period: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Kỳ dạng YYYY-MM'),
  branchCodes: z.array(z.string().trim().min(1)).min(1, 'Bạn chưa chọn chi nhánh kết chuyển').max(500),
  /** Kết chuyển xong thì kết chuyển lại luôn các tháng sau (cùng năm) đã kết chuyển của chi nhánh. */
  cascade: z.boolean().default(false),
});

export type ClosingRunInput = z.input<typeof closingRunSchema>;

/** Lưu danh sách bút toán kết chuyển mẫu: kèm lý do sửa, ghi vào lịch sử phiên bản. */
export const closingRulesSaveSchema = z.object({
  rules: z.array(closingRuleSchema).max(200),
  note: z.string().trim().max(500).default(''),
});

/**
 * Kết chuyển lợi nhuận năm trước khi sang năm mới: số dư của tài khoản lợi nhuận năm nay (4212) đến hết
 * 31/12 năm trước chuyển sang lợi nhuận năm trước (4211), ghi ngày 01/01 của năm mới.
 */
export const yearEndRunSchema = z.object({
  /** Năm MỚI (năm ghi bút toán 01/01). */
  year: z.number().int().min(2000).max(2100),
  branchCodes: z.array(z.string().trim().min(1)).min(1, 'Bạn chưa chọn chi nhánh').max(500),
  fromAccount: z.string().trim().min(3).max(20).default('4212'),
  toAccount: z.string().trim().min(3).max(20).default('4211'),
  /** true: chỉ tính, không ghi. */
  dryRun: z.boolean().default(false),
});

export type YearEndRunInput = z.infer<typeof yearEndRunSchema>;
