/** Kiểu dữ liệu dùng chung của form phiếu. */
import { useQuery } from '@tanstack/react-query';
import { type VoucherInput, type VoucherTemplateInput, type VoucherType } from '@ketoan/contracts';
import { api } from '@/lib/api';
import { money } from '@/lib/format';

export const VOUCHER_META: Record<VoucherType, { title: string; code: string; path: string; helpKey: string; party: string; moneyLabel: string; counterLabel: string }> = {
  receipt: { title: 'Phiếu thu', code: 'ACC51', path: '/operations/cash-receipts', helpKey: 'cash-vouchers', party: 'Người nộp tiền', moneyLabel: 'Thu vào quỹ tiền mặt (TK Nợ)', counterLabel: 'TK ghi Có' },
  payment: { title: 'Phiếu chi', code: 'ACC52', path: '/operations/cash-payments', helpKey: 'cash-vouchers', party: 'Người nhận tiền', moneyLabel: 'Chi từ quỹ tiền mặt (TK Có)', counterLabel: 'TK ghi Nợ' },
  bank_payment: { title: 'Phiếu báo nợ', code: 'ACC53', path: '/operations/bank-payments', helpKey: 'bank-vouchers', party: 'Đơn vị nhận tiền', moneyLabel: 'Chi từ tài khoản ngân hàng (TK Có)', counterLabel: 'TK ghi Nợ' },
  bank_receipt: { title: 'Phiếu báo có', code: 'ACC54', path: '/operations/bank-receipts', helpKey: 'bank-vouchers', party: 'Đơn vị chuyển tiền', moneyLabel: 'Thu vào tài khoản ngân hàng (TK Nợ)', counterLabel: 'TK ghi Có' },
  manual: { title: 'Phiếu kế toán', code: 'ACC16', path: '/operations/manual-vouchers', helpKey: 'manual-vouchers', party: 'Người liên quan', moneyLabel: '', counterLabel: '' },
};

export interface Account { code: string; name: string; isPosting: boolean; trackPartner: boolean; isDebt?: boolean; normalSide: string; trackCostItem: boolean; trackDepartment: boolean; trackContract: boolean; trackEmployee: boolean; trackCase: boolean; trackProject: boolean; trackCapitalSource: boolean }
export interface Dimension { code: string; name: string; isActive: boolean }
export interface TaxCode { code: string; name: string; rate: number; direction: string; isActive: boolean }
export interface OpenItem { id: string; docNo: string; docDate: string; dueDate: string; accountCode: string; remaining: number; overdueDays: number }

export interface LineDraft {
  debit: string; credit: string; amount: string; description: string; creditPartner: string;
  costItem: string; department: string; contract: string; employee: string; case: string; project: string; capitalSource: string; cashflowCode: string;
  taxCode: string; taxAmount: string; invoiceNo: string; invoiceSerial: string; invoiceDate: string; invoicePartnerName: string; invoicePartnerTaxCode: string;
}

export interface ExistingVoucher { id: string; docKey: string; docNo: string; status: string; version: number; payload: VoucherInput; canModify?: boolean; modifyBlockedReason?: string | null; createdByName?: string | null }

/** Bút toán mẫu đang soạn (chế độ mẫu của hộp phiếu). */
export interface TemplateDraft { code: string; name: string; isActive: boolean; isNew: boolean; voucher?: VoucherTemplateInput }

/** Chỉ tiêu báo cáo lưu chuyển tiền tệ (B03-DN trực tiếp) chọn được trên dòng phiếu tiền. */
export const CASHFLOW_CODES: [string, string][] = [
  ['01', 'Thu bán hàng, cung cấp dịch vụ'], ['02', 'Chi trả người cung cấp'], ['03', 'Chi trả người lao động'], ['04', 'Chi phí đi vay đã trả'],
  ['05', 'Nộp thuế TNDN'], ['06', 'Thu khác từ hoạt động kinh doanh'], ['07', 'Chi khác cho hoạt động kinh doanh'],
  ['21', 'Chi mua sắm TSCĐ'], ['22', 'Thu thanh lý TSCĐ'], ['23', 'Chi cho vay'], ['24', 'Thu hồi cho vay'], ['25', 'Chi góp vốn'], ['26', 'Thu hồi góp vốn'], ['27', 'Thu lãi cho vay, cổ tức'],
  ['31', 'Nhận vốn góp'], ['32', 'Trả lại vốn góp'], ['33', 'Thu từ đi vay'], ['34', 'Trả nợ gốc vay'], ['35', 'Trả nợ thuê tài chính'], ['36', 'Trả cổ tức, lợi nhuận'],
];

export const blankLine = (): LineDraft => ({ debit: '', credit: '', amount: '', description: '', creditPartner: '', costItem: '', department: '', contract: '', employee: '', case: '', project: '', capitalSource: '', cashflowCode: '', taxCode: '', taxAmount: '', invoiceNo: '', invoiceSerial: '', invoiceDate: '', invoicePartnerName: '', invoicePartnerTaxCode: '' });

/** Đọc số tiền người dùng gõ (bỏ dấu chấm, phẩy, khoảng trắng phân cách nghìn). */
export const parseAmount = (s: string): number => Number(s.replace(/[.,\s]/g, '')) || 0;

export const showAmount = (s: string): string => (parseAmount(s) ? money(parseAmount(s)) : '');
export const useDimension = (kind: string) => useQuery({ queryKey: ['dimensions', kind], queryFn: () => api.get<Dimension[]>(`/api/v1/dimensions/${kind}`), staleTime: 60_000 });
export type VoucherFormProps = { type: VoucherType; existing?: ExistingVoucher; initial?: VoucherTemplateInput; template?: TemplateDraft; onClose: () => void; onSaved: (docNo: string, docDate: string) => void };
