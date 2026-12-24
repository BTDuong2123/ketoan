/** Bút toán mẫu, bút toán lặp. */
import { z } from 'zod';
import { voucherLineSchema, VOUCHER_TYPES } from './voucher-schemas.js';

/**
 * Bút toán mẫu: thân phiếu nhập tay không có ngày, số phiếu; số tiền dòng được để 0 (nhập khi lập phiếu).
 * Diễn giải (chung và từng dòng) dùng được {ky} (10/2026, Q4/2026, 2026 tuỳ chu kỳ), {thang}, {nam}.
 */
export const voucherTemplateLineSchema = voucherLineSchema.extend({ amount: z.number().finite().min(0).default(0) });

export const voucherTemplateInputSchema = z.object({
  name: z.string().trim().min(1, 'Cần nhập tên mẫu').max(255),
  docType: z.enum(VOUCHER_TYPES),
  isActive: z.boolean().default(true),
  branchCode: z.string().trim().max(32).default(''),
  description: z.string().trim().min(1, 'Cần nhập diễn giải').max(1000),
  counterparty: z.string().trim().max(255).default(''),
  partnerCode: z.string().trim().max(64).optional(),
  reference: z.string().trim().max(255).default(''),
  lines: z.array(voucherTemplateLineSchema).min(1, 'Mẫu phải có ít nhất một dòng').max(500),
});

export type VoucherTemplateInput = z.infer<typeof voucherTemplateInputSchema>;
export const RECURRENCE_FREQUENCIES = { monthly: 'Hằng tháng', quarterly: 'Hằng quý', yearly: 'Hằng năm' } as const;
export type RecurrenceFrequency = keyof typeof RECURRENCE_FREQUENCIES;
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Tháng dạng YYYY-MM');

export const voucherRecurrenceInputSchema = z.object({
  templateCode: z.string().trim().min(1).max(64),
  name: z.string().trim().max(255).default(''),
  frequency: z.enum(['monthly', 'quarterly', 'yearly']),
  /** Ngày phiếu trong tháng; tháng ngắn hơn lấy ngày cuối tháng. */
  dayOfMonth: z.number().int().min(1).max(31),
  startMonth: month,
  endMonth: month.optional(),
  /** Chi nhánh của phiếu sinh ra; trống = chi nhánh trên mẫu. */
  branchCode: z.string().trim().max(32).optional(),
  isActive: z.boolean().default(true),
});

export type VoucherRecurrenceInput = z.infer<typeof voucherRecurrenceInputSchema>;

/** Nhãn kỳ của ngày phiếu theo chu kỳ: 10/2026 (tháng), Q4/2026 (quý), 2026 (năm). */
export function periodLabel(docDate: string, frequency: RecurrenceFrequency = 'monthly'): string {
  const [y, m] = docDate.split('-');
  if (frequency === 'yearly') return y!;
  if (frequency === 'quarterly') return `Q${Math.ceil(Number(m) / 3)}/${y}`;
  return `${m}/${y}`;
}

/** Thay {ky}, {thang}, {nam} trong diễn giải của bút toán mẫu theo ngày phiếu. */
export function fillPeriodText(text: string, docDate: string, frequency: RecurrenceFrequency = 'monthly'): string {
  const [y, m] = docDate.split('-');
  return text.replace(/\{ky\}/g, periodLabel(docDate, frequency)).replace(/\{thang\}/g, m!).replace(/\{nam\}/g, y!);
}
