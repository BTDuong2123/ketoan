/** Kiểu dữ liệu dùng chung của phiếu thu / chi. */
import { type VoucherTemplateInput, type VoucherType } from '@ketoan/contracts';
import { money } from '@/lib/format';
import { type ExistingVoucher } from './VoucherForm';

export interface Account { code: string; name: string; isPosting: boolean; trackPartner: boolean; isDebt?: boolean; normalSide: string; trackCostItem: boolean; trackDepartment: boolean; trackContract: boolean; trackEmployee: boolean }
export interface Dimension { code: string; name: string; isActive: boolean }
export interface TaxCode { code: string; name: string; rate: number; isActive: boolean }
export interface Reason { code: string; name: string; kind: string; counterAccount: string | null; isActive: boolean }
export interface PartnerInfo { code: string; name: string; phone?: string | null; mobile?: string | null; address?: string | null; contactName?: string | null }
export interface OpenItem { id: string; docNo: string; docDate: string; dueDate: string; accountCode: string; amount: number; remaining: number; description: string }

export interface Row {
  key: number;
  account: string; amount: string; partner: string; creditPartner: string; cashflowCode: string; description: string;
  taxCode: string; employee: string; taxAmount: string; invoiceDate: string; costItem: string; invoiceNo: string; invoiceSerial: string; invoiceForm: string;
  invoicePartnerName: string; invoicePartnerTaxCode: string; department: string; contract: string; case: string; project: string; capitalSource: string;
  settleItemId: string; settleDocNo: string; settleDocDate: string; settleTotal: number | null; settleRemaining: number | null;
}

let seq = 0;

export const blankRow = (patch: Partial<Row> = {}): Row => ({
  key: ++seq, account: '', amount: '', partner: '', creditPartner: '', cashflowCode: '', description: '', taxCode: '', employee: '', taxAmount: '', invoiceDate: '', costItem: '',
  invoiceNo: '', invoiceSerial: '', invoiceForm: '', invoicePartnerName: '', invoicePartnerTaxCode: '', department: '', contract: '', case: '', project: '', capitalSource: '',
  settleItemId: '', settleDocNo: '', settleDocDate: '', settleTotal: null, settleRemaining: null, ...patch,
});

export const parseAmount = (s: string): number => Number(s.replace(/[.,\s]/g, '')) || 0;
export const showAmount = (s: string): string => (parseAmount(s) ? money(parseAmount(s)) : '');

export type CashVoucherFormProps = {
  type: Exclude<VoucherType, 'manual'>;
  existing?: ExistingVoucher;
  initial?: VoucherTemplateInput;
  onClose: () => void;
  /** addNew = bấm "Ghi và thêm mới": mở tiếp phiếu trống. */
  onSaved: (docNo: string, docDate: string, addNew: boolean) => void;
};
