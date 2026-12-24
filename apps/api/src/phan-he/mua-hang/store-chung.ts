/** Kiểu dữ liệu, đọc phiếu mua: dùng chung. */
import { z } from 'zod';

export const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày theo dạng YYYY-MM-DD');
export const code = z.string().trim().min(1).max(64);

/** Điều khoản thanh toán (dùng cho chính sách payment_term và điều khoản riêng của phiếu). */
export const termSchema = z.object({
  basis: z.enum(['receipt_date', 'invoice_date', 'order_date', 'fixed', 'immediate', 'prepay']),
  days: z.number().int().min(0).max(3650).default(0),
  workingDays: z.boolean().default(false),
  dayType: z.enum(['working', 'working6', 'calendar']).optional(),
  payDays: z.array(z.number().int().min(1).max(31)).max(10).optional(),
  monthDay: z.number().int().min(1).max(31).optional(),
});
