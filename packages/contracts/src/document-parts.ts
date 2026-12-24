/** Mảnh dùng chung của chứng từ: đối tượng, hoá đơn, dòng hàng, thanh toán, tổng. */
import { z } from 'zod';
import { isHttpUrl } from './url.js';

export const money = z.number().finite();

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}([T ][0-9:.]+(Z|[+-]\d{2}:?\d{2})?)?$/, 'Ngày phải theo dạng YYYY-MM-DD hoặc ISO 8601');

/** Đối tượng (khách hàng, nhà cung cấp). */
export const partnerInputSchema = z.object({
  code: z.string().trim().min(1).max(64).describe('Mã đối tượng ổn định ở hệ thống nguồn (ví dụ số điện thoại khách)'),
  name: z.string().trim().max(255).default(''),
  taxCode: z.string().trim().max(32).optional(),
  address: z.string().trim().max(500).optional(),
  email: z.string().trim().max(255).optional(),
  phone: z.string().trim().max(32).optional(),
});

export type PartnerInput = z.infer<typeof partnerInputSchema>;

/** Thông tin hoá đơn đã phát hành (nếu có): ghi vào sổ hoá đơn, bảng kê bán ra / mua vào. */
export const invoiceInputSchema = z.object({
  no: z.string().trim().min(1).max(32),
  serial: z.string().trim().max(32).default(''),
  form: z.string().trim().max(32).default(''),
  date: isoDate,
  status: z.enum(['valid', 'replaced', 'adjusted', 'cancelled']).default('valid'),
  provider: z.string().trim().max(32).optional(),
  lookupCode: z.string().trim().max(128).optional(),
  /** Số hoá đơn bị thay thế / bị điều chỉnh bởi hoá đơn này. */
  relatedInvoiceNo: z.string().trim().max(32).optional(),
  relation: z.enum(['replaces', 'adjusts']).optional(),
  buyerName: z.string().trim().max(255).optional(),
  buyerLegalName: z.string().trim().max(255).optional(),
  buyerTaxCode: z.string().trim().max(32).optional(),
  buyerAddress: z.string().trim().max(500).optional(),
});

export type InvoiceInput = z.infer<typeof invoiceInputSchema>;

/** Một dòng hàng. */
export const documentLineSchema = z.object({
  lineKey: z.string().trim().min(1).max(64).describe('Khoá dòng ở hệ thống nguồn'),
  sku: z.string().trim().max(64).default(''),
  name: z.string().trim().max(500).default(''),
  unit: z.string().trim().max(32).default(''),
  /** Số lượng quy về đơn vị nhỏ nhất (đơn vị tính tồn kho). */
  qty: z.number().finite().default(0),
  /** Số lượng theo đơn vị bán trên phiếu (lốc, thùng…) và tỉ lệ quy đổi ra đơn vị nhỏ nhất (thông tin, để hiện đúng ĐVT). */
  unitQty: z.number().finite().optional(),
  unitRatio: z.number().positive().optional(),
  /** Đơn giá trước thuế (sau chiết khấu nếu nguồn đã trừ). Chỉ để tham khảo, sổ dùng amountBeforeTax. */
  unitPrice: money.default(0),
  /** Tiền hàng trước thuế, ĐÃ trừ chiết khấu, đã làm tròn như trên hoá đơn. */
  amountBeforeTax: money,
  /** Chiết khấu của dòng (thông tin, đã trừ trong amountBeforeTax). */
  discount: money.default(0),
  /** Mã loại thuế đã khai báo (ví dụ R08, R05, KCT). */
  taxCode: z.string().trim().min(1).max(16),
  taxAmount: money.default(0),
  warehouseCode: z.string().trim().max(64).optional(),
  /** Hàng tặng, khuyến mãi (tiền 0). */
  isGift: z.boolean().default(false),
  /** Không tính vào đơn giá bình quân tháng (quà KM người tiêu dùng nhận kèm phiếu mua — không chia vào giá vốn). Vẫn vào tồn. */
  excludeFromCost: z.boolean().optional(),
  lotNo: z.string().trim().max(64).optional(),
  /** Hạn dùng của lô (thông tin). */
  expDate: isoDate.optional(),
  /** Ghi chú của dòng hàng (thông tin). */
  note: z.string().trim().max(500).optional(),
  /** Giá vốn của dòng nếu nguồn đã có. Để trống thì ghi giá vốn sau. */
  cost: money.optional(),
});

export type DocumentLine = z.infer<typeof documentLineSchema>;

/** Một khoản thanh toán đi kèm chứng từ. */
export const documentPaymentSchema = z.object({
  methodCode: z.string().trim().min(1).max(32).describe('Mã hình thức thanh toán đã khai báo'),
  amount: money,
  reference: z.string().trim().max(255).optional(),
  paidAt: isoDate.optional(),
});

export type DocumentPayment = z.infer<typeof documentPaymentSchema>;

export const documentTotalsSchema = z.object({
  beforeTax: money,
  tax: money,
  total: money,
});

/** Phần chung của mọi chứng từ. */
export const baseDocument = {
  docKey: z.string().trim().min(3).max(160),
  version: z.number().int().min(1).default(1),
  branchCode: z.string().trim().min(1).max(32),
  docNo: z.string().trim().min(1).max(64),
  docDate: isoDate,
  reasonCode: z.string().trim().max(32).optional(),
  description: z.string().trim().max(1000).default(''),
  /**
   * Phiếu nội bộ (ví dụ bill tách hàng không xuất hoá đơn): không ghi sổ hoá đơn, không chuyển sang hệ thống
   * thuế (cơ sở dữ liệu thuế riêng) dù có số hoá đơn.
   */
  internalOnly: z.boolean().default(false),
  partner: partnerInputSchema.optional(),
  /**
   * Nhân viên phụ trách chứng từ (người bán, người thu tiền). Ghi vào mọi dòng sổ của chứng từ
   * để xem công nợ, doanh thu theo nhân viên. Mã chưa có thì tự thêm vào danh mục Nhân viên.
   */
  employee: z.object({ code: z.string().trim().min(1).max(64), name: z.string().trim().max(255).default('') }).optional(),
  invoice: invoiceInputSchema.optional(),
  /** Hạn thanh toán của khoản công nợ chứng từ sinh ra (bán nợ, mua nợ); trống = ngày chứng từ + hạn thanh toán của đối tượng. */
  dueDate: isoDate.optional(),
  sourceSystem: z.string().trim().max(32).default('external'),
  /**
   * Phiếu gốc ở hệ thống nguồn: loại phiếu (ví dụ "sale_order", "customer_return", "transfer_export"), mã phiếu và
   * đường dẫn mở phiếu (nếu có). Chỉ để tra cứu và lọc ở trạm ACC14, không dùng để định khoản.
   */
  sourceRef: z.object({ type: z.string().trim().max(64), id: z.string().trim().max(64), label: z.string().trim().max(120).optional(), url: z.string().trim().max(500).optional().transform((u) => (u && isHttpUrl(u) ? u : undefined)) }).optional(),
  /** Dữ liệu thêm của hệ thống nguồn, lưu nguyên để tra cứu, không dùng để định khoản. */
  extra: z.record(z.string(), z.unknown()).optional(),
};

/** Một dòng hàng của phiếu kho (chuyển kho, điều chỉnh kho): chỉ có số lượng và giá trị. */
export const stockLineSchema = z.object({
  lineKey: z.string().trim().min(1).max(64),
  sku: z.string().trim().min(1).max(64),
  name: z.string().trim().max(500).default(''),
  unit: z.string().trim().max(32).default(''),
  qty: z.number().finite(),
  /**
   * Giá trị của dòng theo giá vốn (số dương). Để 0 khi hệ thống nguồn chưa có giá vốn:
   * phần mềm định giá khi tính giá vốn bình quân của tháng.
   */
  amount: money.default(0),
  /** Kho của dòng (chuyển kho: kho XUẤT của chi nhánh xuất). Trống = kho mặc định của chi nhánh. */
  warehouseCode: z.string().trim().max(64).optional(),
  /** Chuyển kho (một chứng từ cho cả cặp): kho NHẬN của chi nhánh nhận. Trống = kho mặc định của chi nhánh nhận.
   *  Chuyển giữa hai kho trong CÙNG chi nhánh (toBranchCode = branchCode): bắt buộc warehouseCode và toWarehouseCode khác nhau. */
  toWarehouseCode: z.string().trim().max(64).optional(),
});

export type StockLine = z.infer<typeof stockLineSchema>;
export const stockTotalsSchema = z.object({ total: money });

/** Một khoản phân bổ của phiếu thu / trả tiền: trả cho công nợ nào, của chi nhánh nào. */
export const paymentAllocationSchema = z.object({
  lineKey: z.string().trim().min(1).max(64),
  amount: money.positive(),
  /** Chi nhánh đang giữ công nợ (hoá đơn). Bỏ trống = chi nhánh lập phiếu. Khác chi nhánh lập phiếu = thu hộ / trả hộ. */
  branchCode: z.string().trim().max(32).optional(),
  /** docKey của hoá đơn được trả (để tra cứu). */
  invoiceDocKey: z.string().trim().max(160).optional(),
  description: z.string().trim().max(500).optional(),
});

export type PaymentAllocation = z.infer<typeof paymentAllocationSchema>;

export const paymentDocument = {
  ...baseDocument,
  /** Hình thức thanh toán: quyết định tài khoản tiền (TM → 1111, CK → 112…). */
  methodCode: z.string().trim().min(1).max(32),
  /**
   * Chiều tiền: in = thu vào quỹ / tài khoản, out = chi ra. Bỏ trống: thanh toán khách hàng = in, thanh toán nhà cung cấp
   * = out. Chi trả tiền khách (hàng bán trả lại, trả tiền thừa) = customer_payment + out; nhà cung cấp trả lại tiền =
   * supplier_payment + in.
   */
  direction: z.enum(['in', 'out']).optional(),
  /** Các khoản phân bổ. Tổng phân bổ ≤ tổng phiếu; phần còn lại ghi vào công nợ tại chi nhánh lập phiếu. */
  lines: z.array(paymentAllocationSchema).max(2000).default([]),
  totals: z.object({ total: money.positive() }),
};
