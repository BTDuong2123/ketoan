/** Hoá đơn nhà cung cấp: dữ liệu vào. */
import { z } from 'zod';
import { money, day } from './invoice-common.js';

export const invoiceLineSchema = z.object({
  id: z.string().optional(),
  lineNo: z.number().int().min(1).optional(),
  supplierSku: z.string().trim().max(100).default(''),
  supplierName: z.string().trim().max(500).default(''),
  supplierUnit: z.string().trim().max(50).default(''),
  qty: z.number().finite().refine((x) => x !== 0, 'Số lượng phải khác 0'),
  price: z.number().finite().min(0, 'Đơn giá không được âm').default(0),
  discountAmount: z.number().finite().min(0).default(0),
  amount: money.default(0),
  taxRate: z.number().min(0).max(100).nullable().default(null),
  taxAmount: money.default(0),
  isGift: z.boolean().default(false),
  sku: z.string().trim().max(64).nullable().optional().transform((x) => x || null),
  unit: z.string().trim().max(32).nullable().optional().transform((x) => x || null),
  matchSource: z.enum(['alias', 'declared', 'own_sku', 'manual', 'none']).default('none'),
}).refine((l) => l.supplierName || l.supplierSku, { message: 'Dòng hàng thiếu tên / mã hàng bên NCC', path: ['supplierName'] });

export const invoiceInputSchema = z.object({
  partnerCode: z.string().trim().min(1, 'Chọn nhà cung cấp'),
  form: z.string().trim().max(20).default(''),
  series: z.string().trim().max(20).default(''),
  no: z.string().trim().min(1, 'Nhập số hoá đơn').max(30),
  date: day,
  sellerTaxCode: z.string().trim().max(20).default(''),
  sellerName: z.string().trim().max(300).default(''),
  buyerTaxCode: z.string().trim().max(20).default(''),
  totalBeforeTax: money.default(0),
  totalDiscount: money.default(0),
  totalTax: money.default(0),
  total: money.default(0),
  source: z.enum(['manual', 'excel', 'ai', 'api']).default('manual'),
  note: z.string().max(1000).default(''),
  data: z.record(z.string(), z.unknown()).default({}),
  lines: z.array(invoiceLineSchema).min(1, 'Hoá đơn chưa có dòng hàng').max(2000),
});

export type InvoiceInput = z.infer<typeof invoiceInputSchema>;

export const parsedInvoiceSchema = z.object({
  form: z.string().optional(), series: z.string().optional(), no: z.coerce.string().min(1), date: z.string().optional(),
  sellerTaxCode: z.string().optional(), sellerName: z.string().optional(), buyerTaxCode: z.string().optional(), priceIncludesVat: z.boolean().optional(),
  totalBeforeTax: z.number().optional(), totalDiscount: z.number().optional(), totalTax: z.number().optional(), total: z.number().optional(),
  data: z.record(z.string(), z.unknown()).optional(),
  lines: z.array(z.object({
    supplierSku: z.coerce.string().optional(), supplierName: z.coerce.string().default(''), supplierUnit: z.coerce.string().optional(), qty: z.number(), price: z.number().optional(),
    discountAmount: z.number().optional(), amount: z.number().optional(), taxRate: z.number().nullable().optional(), taxAmount: z.number().optional(), isGift: z.boolean().optional(),
  })).max(2000),
});
