/**
 * Khuôn chứng từ gửi vào phần mềm kế toán (API: POST /api/v1/documents).
 *
 * Nguyên tắc:
 * - Mỗi chứng từ có `docKey` duy nhất trong một đơn vị và `version` tăng dần.
 *   Gửi lại cùng version → bỏ qua (không ghi trùng). Version mới → chờ định khoản lại
 *   ở trạm ACC14 (bút toán cũ giữ tới khi định khoản lại, đảo bằng ghi số âm).
 * - Số tiền là số đã chốt ở hệ thống nguồn (đúng như trên hoá đơn đã phát hành).
 *   Phần mềm kế toán không tính lại thuế, chỉ kiểm tra tổng và định khoản.
 * - Mọi mã (chi nhánh, lý do, loại thuế, hình thức thanh toán) là mã đã khai báo
 *   ở phần Danh mục của phần mềm kế toán.
 */
import { z } from 'zod';
import { baseDocument, documentLineSchema, documentPaymentSchema, money, documentTotalsSchema, stockLineSchema, stockTotalsSchema, paymentDocument } from './document-parts.js';

export { partnerInputSchema, invoiceInputSchema, documentLineSchema, documentPaymentSchema, documentTotalsSchema, stockLineSchema, paymentAllocationSchema, type PartnerInput, type InvoiceInput, type DocumentLine, type DocumentPayment, type StockLine, type PaymentAllocation } from './document-parts.js';

export const saleDocumentSchema = z.object({
  ...baseDocument,
  docType: z.literal('sale'),
  lines: z.array(documentLineSchema).min(0).max(2000),
  payments: z.array(documentPaymentSchema).default([]),
  /**
   * Đối trừ (đổi trả): khách trả hàng rồi mua đơn này, tiền hàng trả lại được trừ vào đơn — KHÔNG phải tiền thật.
   * Mỗi dòng: docKey của phiếu hoàn được đối trừ, số tiền. Không sinh bút toán tiền; công nợ của khách giữa phiếu hoàn
   * và đơn này được đối trừ với nhau (khách chỉ trả thêm phần chênh bằng phiếu thu thật).
   */
  offsets: z.array(z.object({ docKey: z.string().trim().min(3).max(160), amount: money.positive() })).default([]),
  totals: documentTotalsSchema,
});

export const saleReturnDocumentSchema = z.object({
  ...baseDocument,
  docType: z.literal('sale_return'),
  /** docKey của hoá đơn bán gốc. */
  originalDocKey: z.string().trim().max(160).optional(),
  lines: z.array(documentLineSchema).min(1).max(2000),
  /** Tiền trả lại khách (nếu có). */
  payments: z.array(documentPaymentSchema).default([]),
  totals: documentTotalsSchema,
});

/**
 * Nhập mua hàng. `partner` là nhà cung cấp; `invoice` là hoá đơn đầu vào (có thì ghi sổ hoá đơn và
 * bảng kê mua vào). Dòng hàng dùng loại thuế đầu vào (V05, V08, V10…). `payments`: tiền trả ngay.
 */
export const purchaseDocumentSchema = z.object({
  ...baseDocument,
  docType: z.literal('purchase'),
  lines: z.array(documentLineSchema).min(1).max(2000),
  payments: z.array(documentPaymentSchema).default([]),
  totals: documentTotalsSchema,
});

/** Trả hàng cho nhà cung cấp. Số tiền là số DƯƠNG (số hàng trả). */
export const purchaseReturnDocumentSchema = z.object({
  ...baseDocument,
  docType: z.literal('purchase_return'),
  /** docKey của phiếu nhập mua gốc. */
  originalDocKey: z.string().trim().max(160).optional(),
  lines: z.array(documentLineSchema).min(1).max(2000),
  /** Tiền nhà cung cấp trả lại (nếu có). */
  payments: z.array(documentPaymentSchema).default([]),
  totals: documentTotalsSchema,
});

/**
 * Chuyển kho giữa hai chi nhánh. Hai cách gửi:
 *   - Một chứng từ cho cả cặp (không có `leg`): `branchCode` là chi nhánh XUẤT, `toBranchCode` (bắt buộc) là chi nhánh
 *     NHẬN. Phía xuất ghi sổ ngay; phía nhận ghi khi `status = 'received'` (gửi lại `version` mới khi đã nhận).
 *   - Mỗi đầu một chứng từ (`leg`), như phiếu xuất nội bộ / phiếu nhận nội bộ của từng cửa hàng: `branchCode` luôn là
 *     chi nhánh của CHÍNH phiếu; `leg = 'out'` (xuất đi, `toBranchCode` = nơi nhận nếu biết) chỉ ghi bút toán và thẻ kho
 *     xuất của chi nhánh đó; `leg = 'in'` (nhận về, `fromBranchCode` = nơi gửi nếu biết) chỉ ghi phần nhập. Nơi đến /
 *     nơi gửi chỉ để mô tả và đặt đối tượng trên tài khoản hàng đang chuyển; không biết thì để trống.
 */
export const transferDocumentSchema = z.object({
  ...baseDocument,
  docType: z.literal('transfer'),
  leg: z.enum(['out', 'in']).optional(),
  toBranchCode: z.string().trim().min(1).max(32).optional(),
  fromBranchCode: z.string().trim().min(1).max(32).optional(),
  status: z.enum(['shipped', 'received']).default('received'),
  lines: z.array(stockLineSchema).min(1).max(2000),
  totals: stockTotalsSchema,
});

/**
 * Điều chỉnh kho: tăng (kiểm kê thừa…), giảm (kiểm kê thiếu, hàng hỏng, xuất dùng…), hoặc `mixed` — mỗi dòng mang
 * số lượng CÓ DẤU (dương = tăng, âm = giảm), như phiếu điều chỉnh tồn ghi chênh lệch +/− từng mặt hàng.
 */
export const stockAdjustmentDocumentSchema = z.object({
  ...baseDocument,
  docType: z.literal('stock_adjustment'),
  direction: z.enum(['increase', 'decrease', 'mixed']),
  lines: z.array(stockLineSchema).min(1).max(2000),
  totals: stockTotalsSchema,
});

/**
 * Chuyển tiền giữa hai chi nhánh (`branchCode` = nơi chuyển, `toBranchCode` = nơi nhận), hoặc trong một
 * chi nhánh giữa quỹ và ngân hàng (`toBranchCode` = `branchCode`, hai hình thức khác nhau).
 * Hình thức thanh toán quyết định tài khoản tiền mỗi phía (TM → 1111, CK → 112…); có mã tài khoản ngân hàng
 * (`fromBankCode` / `toBankCode`, danh mục Tài khoản ngân hàng) thì tài khoản tiền là tài khoản kế toán của ngân hàng đó.
 * Phía chuyển ghi sổ ngay; phía nhận ghi khi `status = 'received'`.
 * `reasonCode` là lý do chi (phía chuyển), `toReasonCode` là lý do thu (phía nhận).
 */
export const cashTransferDocumentSchema = z.object({
  ...baseDocument,
  docType: z.literal('cash_transfer'),
  toBranchCode: z.string().trim().min(1).max(32),
  fromMethodCode: z.string().trim().min(1).max(32).default('TM'),
  toMethodCode: z.string().trim().min(1).max(32).default('TM'),
  /** Tài khoản ngân hàng rút tiền (phía chuyển); trống = theo hình thức (tiền mặt). */
  fromBankCode: z.string().trim().max(32).optional(),
  /** Tài khoản ngân hàng nộp tiền (phía nhận); trống = theo hình thức (tiền mặt). */
  toBankCode: z.string().trim().max(32).optional(),
  /** Lý do thu phía nhận; trống hoặc lý do không ghi sổ = lý do mặc định của chuyển tiền. */
  toReasonCode: z.string().trim().max(32).optional(),
  status: z.enum(['sent', 'received']).default('received'),
  totals: z.object({ total: money.positive() }),
});

/**
 * Thanh toán khách hàng (phiếu thu tiền khách, hoặc phiếu chi trả tiền khách khi `direction = out`). `partner` là khách;
 * `branchCode` là nơi thu / chi tiền. Phiếu thu của đơn bán: mỗi phiếu một chứng từ, ngày = ngày thu, `lines[].invoiceDocKey`
 * = docKey của phiếu bán (phiếu chi trả khách: docKey phiếu hoàn) — công nợ tự đối trừ đúng hoá đơn đó.
 */
export const customerPaymentDocumentSchema = z.object({ ...paymentDocument, docType: z.literal('customer_payment') });

/** Trả tiền nhà cung cấp. `partner` là nhà cung cấp; `branchCode` là nơi chi tiền. */
export const supplierPaymentDocumentSchema = z.object({ ...paymentDocument, docType: z.literal('supplier_payment') });

export const ingestDocumentSchema = z.discriminatedUnion('docType', [
  saleDocumentSchema,
  saleReturnDocumentSchema,
  purchaseDocumentSchema,
  purchaseReturnDocumentSchema,
  transferDocumentSchema,
  stockAdjustmentDocumentSchema,
  cashTransferDocumentSchema,
  customerPaymentDocumentSchema,
  supplierPaymentDocumentSchema,
]);

export type IngestDocument = z.infer<typeof ingestDocumentSchema>;
export type SaleDocument = z.infer<typeof saleDocumentSchema>;
export type SaleReturnDocument = z.infer<typeof saleReturnDocumentSchema>;
export type PurchaseDocument = z.infer<typeof purchaseDocumentSchema>;
export type PurchaseReturnDocument = z.infer<typeof purchaseReturnDocumentSchema>;
export type TransferDocument = z.infer<typeof transferDocumentSchema>;
export type StockAdjustmentDocument = z.infer<typeof stockAdjustmentDocumentSchema>;
export type CashTransferDocument = z.infer<typeof cashTransferDocumentSchema>;
export type CustomerPaymentDocument = z.infer<typeof customerPaymentDocumentSchema>;
export type SupplierPaymentDocument = z.infer<typeof supplierPaymentDocumentSchema>;

/** Chứng từ mua bán: có tiền hàng, thuế, hoá đơn, thanh toán. */
export type TradeDocument = SaleDocument | SaleReturnDocument | PurchaseDocument | PurchaseReturnDocument;

/** Phiếu kho: chỉ có số lượng và giá trị hàng. */
export type StockDocument = TransferDocument | StockAdjustmentDocument;

/** Phiếu tiền: chuyển tiền, thu tiền khách, trả tiền nhà cung cấp. */
export type CashDocument = CashTransferDocument | CustomerPaymentDocument | SupplierPaymentDocument;

export function isStockDocumentType(doc: IngestDocument): doc is StockDocument {
  return doc.docType === 'transfer' || doc.docType === 'stock_adjustment';
}

export function isCashDocument(doc: IngestDocument): doc is CashDocument {
  return doc.docType === 'cash_transfer' || doc.docType === 'customer_payment' || doc.docType === 'supplier_payment';
}

/** Mã hàng xuất hiện trên chứng từ (phiếu tiền không có). */
export function skusOf(doc: IngestDocument): string[] {
  if (isCashDocument(doc)) return [];
  return [...new Set((doc.lines as { sku: string }[]).map((l) => l.sku).filter(Boolean))];
}

export function isTradeDocument(doc: IngestDocument): doc is TradeDocument {
  return doc.docType === 'sale' || doc.docType === 'sale_return' || doc.docType === 'purchase' || doc.docType === 'purchase_return';
}

/** Chiều của chứng từ mua bán đối với sổ hoá đơn: bán ra (output) hay mua vào (input). */
export function invoiceDirection(doc: TradeDocument): 'output' | 'input' {
  return doc.docType === 'purchase' || doc.docType === 'purchase_return' ? 'input' : 'output';
}

/** Gửi nhiều chứng từ một lần (tối đa 200). */
export const ingestBatchSchema = z.object({
  documents: z.array(z.unknown()).min(1).max(200),
});

/** Kết quả xử lý một chứng từ. */
export interface IngestResult {
  docKey: string;
  version: number;
  /** pending: chứng từ đã lưu, đang chờ định khoản ở trạm ACC14. */
  status: 'posted' | 'unchanged' | 'error' | 'pending';
  /** Mã bút toán đã ghi. */
  entryIds?: string[];
  /** Định khoản lại: số bút toán giữ nguyên (không đổi) và số bút toán bị đảo. */
  kept?: number;
  /** Trong số bút toán giữ: số bút toán chỉ cập nhật thông tin đầu tại chỗ (số hoá đơn, diễn giải…). */
  updated?: number;
  reversed?: number;
  error?: { code: string; message: string };
}

/**
 * Chế độ định khoản theo loại chứng từ (cài ở trạm Định khoản tự động — ACC14):
 *   approve : (mặc định) chứng từ tới chỉ được lưu, hiện ở trạm ACC14 thẻ "Chờ định khoản"; chưa vào sổ, kho, bán hàng,
 *             sổ hoá đơn cho tới khi kế toán định khoản (chọn nhiều, định khoản theo lô);
 *   auto    : định khoản ngay khi chứng từ tới.
 * Áp dụng cho chứng từ đẩy vào cổng chờ (POST /api/v1/documents). Chứng từ kéo về từ hệ thống kết nối luôn chờ định
 * khoản. Phiếu thu chi, phiếu kế toán do kế toán tự lập thì ghi ngay ở chính phiếu.
 */
export const APPROVABLE_DOC_TYPES = ['sale', 'sale_return', 'purchase', 'purchase_return', 'transfer', 'stock_adjustment', 'cash_transfer', 'customer_payment', 'supplier_payment'] as const;

export type ApprovableDocType = (typeof APPROVABLE_DOC_TYPES)[number];
export const postingModesSchema = z.object(Object.fromEntries(APPROVABLE_DOC_TYPES.map((t) => [t, z.enum(['auto', 'approve']).default('approve')])) as Record<ApprovableDocType, z.ZodDefault<z.ZodEnum<{ auto: 'auto'; approve: 'approve' }>>>);
export type PostingModes = z.infer<typeof postingModesSchema>;
