/**
 * Khuôn chứng từ kế toán NHẬP TAY.
 *
 * 1. Phiếu thu, phiếu chi, phiếu báo có, phiếu báo nợ, phiếu kế toán
 *    (API: POST /api/v1/vouchers, PUT /api/v1/vouchers/:id).
 *    Mỗi dòng là một cặp định khoản Nợ / Có với một số tiền dương.
 *      - Phiếu thu    : tài khoản Nợ phải là tiền mặt (111).
 *      - Phiếu chi    : tài khoản Có phải là tiền mặt (111).
 *      - Phiếu báo có : tài khoản Nợ phải là tiền gửi / tiền đang chuyển (112, 113).
 *      - Phiếu báo nợ : tài khoản Có phải là tiền gửi / tiền đang chuyển (112, 113).
 *      - Phiếu kế toán: tự do, miễn tài khoản là tài khoản chi tiết đang dùng.
 *
 * 2. Số dư tài khoản đầu kỳ (API: POST /api/v1/opening-balances, PUT /api/v1/opening-balances/:id).
 *    Mỗi dòng là số dư Nợ HOẶC số dư Có của một tài khoản (kèm đối tượng nếu tài khoản theo dõi đối tượng).
 */
import { z } from 'zod';
import { VOUCHER_TYPES, voucherLineSchema } from './voucher-schemas.js';

export { VOUCHER_TYPES, voucherLineSchema } from './voucher-schemas.js';
export { voucherTemplateLineSchema, voucherTemplateInputSchema, RECURRENCE_FREQUENCIES, voucherRecurrenceInputSchema, periodLabel, fillPeriodText, type VoucherTemplateInput, type RecurrenceFrequency, type VoucherRecurrenceInput } from './voucher-templates.js';
export { CLOSING_MODES, closingRuleSchema, closingRunSchema, closingRulesSaveSchema, yearEndRunSchema, type ClosingMode, type ClosingRule, type ClosingRunInput, type YearEndRunInput } from './closing-schemas.js';

export type VoucherType = (typeof VOUCHER_TYPES)[number];

/** Tiền tố số phiếu tự cấp: PT26-000001, PC…, BC…, BN…, PK…; số dư đầu kỳ: SD…. */
export const VOUCHER_PREFIX: Record<VoucherType | 'opening', string> = {
  receipt: 'PT',
  payment: 'PC',
  bank_receipt: 'BC',
  bank_payment: 'BN',
  manual: 'PK',
  opening: 'SD',
};

/**
 * Luật tài khoản tiền của từng loại phiếu: phía nào (Nợ / Có) phải là tài khoản tiền,
 * và được dùng những đầu số nào. Phiếu kế toán không ràng buộc.
 */
export const VOUCHER_MONEY: Record<VoucherType, { side: 'debit' | 'credit'; prefixes: readonly string[]; label: string } | null> = {
  receipt: { side: 'debit', prefixes: ['111'], label: 'Phiếu thu: tài khoản Nợ phải là tiền mặt (111)' },
  payment: { side: 'credit', prefixes: ['111'], label: 'Phiếu chi: tài khoản Có phải là tiền mặt (111)' },
  bank_receipt: { side: 'debit', prefixes: ['112', '113'], label: 'Phiếu báo có: tài khoản Nợ phải là tiền gửi ngân hàng (112, 113)' },
  bank_payment: { side: 'credit', prefixes: ['112', '113'], label: 'Phiếu báo nợ: tài khoản Có phải là tiền gửi ngân hàng (112, 113)' },
  manual: null,
};

/** Tài khoản có hợp lệ làm tài khoản tiền của loại phiếu không. */
export const isMoneyAccountFor = (type: VoucherType, code: string): boolean => {
  const rule = VOUCHER_MONEY[type];
  return !rule || rule.prefixes.some((p) => code.startsWith(p));
};

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày dạng YYYY-MM-DD');
export type VoucherLine = z.infer<typeof voucherLineSchema>;

/** Danh mục chiều phân tích. */
/** Danh mục dùng chung bảng dimensions. tool_group, usage_purpose chỉ gắn trên thẻ tài sản, không phải chiều phân tích dòng phiếu. */
export const DIMENSION_KINDS = ['cost_item', 'department', 'contract', 'employee', 'case', 'project', 'capital_source', 'tool_group', 'usage_purpose'] as const;

export type DimensionKind = (typeof DIMENSION_KINDS)[number];
export const DIMENSION_LABELS: Record<DimensionKind, string> = { cost_item: 'Khoản mục', department: 'Bộ phận', contract: 'Hợp đồng', employee: 'Nhân viên', case: 'Vụ việc', project: 'Dự án', capital_source: 'Nguồn vốn', tool_group: 'Nhóm công cụ dụng cụ', usage_purpose: 'Mục đích sử dụng' };

/**
 * Các chiều phân tích ghi trên dòng phiếu: tên trường trên dòng phiếu và trong cột dims của dòng sổ (field),
 * loại danh mục (kind), cờ theo dõi trên tài khoản (flag). Thêm chiều mới: thêm vào đây, DIMENSION_KINDS,
 * migration (CHECK của dimensions + cột cờ trên accounts).
 */
export const ANALYSIS_DIMS = [
  { field: 'costItem', kind: 'cost_item', flag: 'trackCostItem', label: 'Khoản mục' },
  { field: 'department', kind: 'department', flag: 'trackDepartment', label: 'Bộ phận' },
  { field: 'contract', kind: 'contract', flag: 'trackContract', label: 'Hợp đồng' },
  { field: 'employee', kind: 'employee', flag: 'trackEmployee', label: 'Nhân viên' },
  { field: 'case', kind: 'case', flag: 'trackCase', label: 'Vụ việc' },
  { field: 'project', kind: 'project', flag: 'trackProject', label: 'Dự án' },
  { field: 'capitalSource', kind: 'capital_source', flag: 'trackCapitalSource', label: 'Nguồn vốn' },
] as const;

export type AnalysisDimField = (typeof ANALYSIS_DIMS)[number]['field'];

/** Loại hợp đồng (lưu ở extra.type của danh mục hợp đồng). */
export const CONTRACT_TYPES = [
  ['rent', 'Thuê nhà, mặt bằng'],
  ['goods_supplier', 'Nhà cung cấp hàng hoá'],
  ['asset_service', 'Mua tài sản, chi phí, dịch vụ'],
  ['credit', 'Tín dụng, vay'],
  ['sale', 'Bán hàng'],
  ['other', 'Khác'],
] as const;

export const dimensionInputSchema = z.object({
  name: z.string().trim().min(1).max(255),
  parentCode: z.string().trim().max(64).optional(),
  note: z.string().trim().max(500).default(''),
  isActive: z.boolean().default(true),
  /** Thông tin thêm của hợp đồng: type, signedDate, endDate, value, partnerCode, landlordTax. */
  extra: z.record(z.string(), z.unknown()).default({}),
});

export type DimensionInput = z.infer<typeof dimensionInputSchema>;

/**
 * Mục đích của phiếu nhập tay (để lọc danh sách và mở đúng màn):
 *   offset            cấn trừ công nợ
 *   ar_increase / ar_decrease   ghi tăng / ghi giảm công nợ phải thu
 *   ap_increase / ap_decrease   ghi tăng / ghi giảm công nợ phải trả
 *   deposit_received  khách đặt cọc, trả trước        deposit_paid  đặt cọc, trả trước cho nhà cung cấp
 */
export const VOUCHER_PURPOSES = {
  offset: 'Cấn trừ công nợ',
  ar_increase: 'Ghi tăng công nợ phải thu',
  ar_decrease: 'Ghi giảm công nợ phải thu',
  ap_increase: 'Ghi tăng công nợ phải trả',
  ap_decrease: 'Ghi giảm công nợ phải trả',
  deposit_received: 'Khách đặt cọc, trả trước',
  deposit_paid: 'Đặt cọc, trả trước cho nhà cung cấp',
} as const;

export type VoucherPurpose = keyof typeof VOUCHER_PURPOSES;
export const VOUCHER_PURPOSE_CODES = ['offset', 'ar_increase', 'ar_decrease', 'ap_increase', 'ap_decrease', 'deposit_received', 'deposit_paid'] as const;

/** Loại chứng từ nguồn nhận từ hệ thống mua hàng, bán hàng (chỉ lưu để tham chiếu khi lập phiếu công nợ). */
export const REFERENCE_DOC_KINDS = {
  purchase_order: 'Đơn đặt hàng mua',
  purchase_quotation: 'Báo giá mua',
  goods_receipt: 'Phiếu nhập hàng',
  purchase_return: 'Phiếu xuất trả nhà cung cấp',
  sales_order: 'Đơn bán hàng',
  sales_quotation: 'Báo giá bán',
  goods_issue: 'Phiếu xuất hàng',
  sales_return: 'Phiếu khách trả hàng',
  purchase_invoice: 'Hoá đơn mua vào (từ cổng hoá đơn điện tử)',
  sales_invoice: 'Hoá đơn bán ra (từ cổng hoá đơn điện tử)',
  other: 'Khác',
} as const;

export type ReferenceDocKind = keyof typeof REFERENCE_DOC_KINDS;

export const voucherInputSchema = z.object({
  docType: z.enum(VOUCHER_TYPES),
  branchCode: z.string().trim().min(1).max(32),
  docDate: day,
  /** Để trống: hệ thống tự cấp số theo loại phiếu và năm. */
  docNo: z.string().trim().max(64).optional(),
  description: z.string().trim().min(1, 'Cần nhập diễn giải').max(1000),
  /** Người nộp tiền / người nhận tiền (ghi trên phiếu in). */
  counterparty: z.string().trim().max(255).default(''),
  /** Đối tượng công nợ chung của phiếu (mã ở danh mục Đối tượng). */
  partnerCode: z.string().trim().max(64).optional(),
  /** Số chứng từ gốc kèm theo (hoá đơn, giấy báo có…). */
  reference: z.string().trim().max(255).default(''),
  /** Lý do thu / chi (mã ở danh mục Lý do); ghi lên bút toán. */
  reasonCode: z.string().trim().max(64).optional(),
  /** Nhân viên lập / phụ trách phiếu (mã ở danh mục Nhân viên); dòng chưa chọn nhân viên lấy theo ô này. */
  employeeCode: z.string().trim().max(64).optional(),
  /** Tên, điện thoại, địa chỉ của khách hàng / nhà cung cấp in trên phiếu. */
  partnerName: z.string().trim().max(255).optional(),
  phone: z.string().trim().max(64).optional(),
  address: z.string().trim().max(500).optional(),
  /** Mục đích của phiếu (xem VOUCHER_PURPOSES); để trống với phiếu thường. */
  purpose: z.enum(VOUCHER_PURPOSE_CODES).optional(),
  /** Hạn thanh toán của khoản công nợ phiếu này sinh ra; trống = ngày phiếu + hạn thanh toán của đối tượng. */
  dueDate: day.optional(),
  /** Khoá chứng từ nguồn (reference_documents.doc_key) mà phiếu này lập từ đó; chứng từ nguồn chuyển sang "đã dùng". */
  sourceDocKey: z.string().trim().max(160).optional(),
  /** Phiếu này thanh toán cho các khoản công nợ nào (id ở /api/v1/debt-items) và mỗi khoản bao nhiêu. */
  settle: z.array(z.object({ debtItemId: z.string().regex(/^[1-9][0-9]*$/), amount: z.number().finite().positive() })).max(500).optional(),
  lines: z.array(voucherLineSchema).min(1, 'Phiếu phải có ít nhất một dòng').max(500),
});

export type VoucherInput = z.infer<typeof voucherInputSchema>;

/** Một dòng số dư đầu kỳ: đúng một trong hai cột Dư Nợ / Dư Có lớn hơn 0. */
export const openingLineSchema = z
  .object({
    accountCode: z.string().trim().min(3).max(20),
    partnerCode: z.string().trim().max(64).optional(),
    debit: z.number().finite().min(0).default(0),
    credit: z.number().finite().min(0).default(0),
  })
  .refine((l) => l.debit > 0 !== l.credit > 0, { message: 'Mỗi dòng nhập Dư Nợ hoặc Dư Có (không nhập cả hai, không để trống cả hai)' });

export type OpeningLine = z.infer<typeof openingLineSchema>;

export const openingInputSchema = z.object({
  branchCode: z.string().trim().min(1).max(32),
  /** Ngày chốt số dư: thường là ngày cuối của kỳ trước kỳ bắt đầu dùng phần mềm. */
  docDate: day,
  docNo: z.string().trim().max(64).optional(),
  description: z.string().trim().max(1000).default('Số dư đầu kỳ'),
  /**
   * Tài khoản nhận phần chênh lệch khi tổng Dư Nợ ≠ tổng Dư Có (ví dụ nhập số dư riêng từng chi nhánh).
   * Để trống thì hai tổng phải bằng nhau.
   */
  balancingAccount: z.string().trim().max(20).optional(),
  lines: z.array(openingLineSchema).min(1, 'Cần ít nhất một dòng số dư').max(5000),
});

export type OpeningInput = z.infer<typeof openingInputSchema>;
