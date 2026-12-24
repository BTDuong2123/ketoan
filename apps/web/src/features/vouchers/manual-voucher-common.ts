/** Kiểu dữ liệu, chuyển đổi dòng dùng chung của phiếu kế toán. */
import type { VoucherLine, VoucherTemplateInput } from '@ketoan/contracts';
import { money } from '@/lib/format';
import { type ExistingVoucher } from './VoucherForm';
import { parseAmount } from './CashVoucherForm';

export interface Account { code: string; name: string; trackPartner: boolean; isDebt?: boolean; normalSide: string; trackCostItem: boolean; trackDepartment: boolean; trackContract: boolean }
export interface Dimension { code: string; name: string; isActive: boolean }
export interface TaxCode { code: string; name: string; rate: number; isActive: boolean }
export interface Reason { code: string; name: string; kind: string; isActive: boolean }

/** Thông tin chung của một dòng (dòng chính hoặc tài khoản đối ứng). */
interface Base {
  key: number; account: string; partner: string; description: string; employee: string; department: string; contract: string; costItem: string;
}

export interface Counter extends Base { amount: string }

export interface Row extends Base {
  debit: string; credit: string;
  taxCode: string; invoicePartnerTaxCode: string; taxAmount: string; invoiceDate: string; invoiceNo: string; invoiceSerial: string; invoiceForm: string; invoicePartnerName: string;
  case: string; project: string; capitalSource: string; cashflowCode: string;
  counters: Counter[];
}

let seq = 0;
export const base = (p: Partial<Base> = {}): Base => ({ key: ++seq, account: '', partner: '', description: '', employee: '', department: '', contract: '', costItem: '', ...p });

export const blankRow = (p: Partial<Row> = {}): Row => ({
  ...base(), debit: '', credit: '', taxCode: '', invoicePartnerTaxCode: '', taxAmount: '', invoiceDate: '', invoiceNo: '', invoiceSerial: '', invoiceForm: '', invoicePartnerName: '',
  case: '', project: '', capitalSource: '', cashflowCode: '', counters: [], ...p,
});

export const amountOf = (r: Row) => parseAmount(r.debit) || parseAmount(r.credit);

/** Số tiền tài khoản đối ứng phải cộng đủ: tiền của dòng + tiền thuế của dòng (cặp thuế ghi sổ cùng đối ứng đầu tiên). */
export const needOf = (r: Row) => amountOf(r) + parseAmount(r.taxAmount);

export const sideOf = (r: Row): 'debit' | 'credit' => (parseAmount(r.debit) ? 'debit' : 'credit');

/** Dựng lại các dòng chính + đối ứng từ các cặp đã lưu (phiếu cũ không có group: mỗi cặp một dòng chính ghi Nợ). */
export function rowsFromLines(lines: VoucherLine[], headPartner = ''): Row[] {
  const groups = new Map<string, VoucherLine[]>();
  lines.forEach((l, i) => { const k = l.group !== undefined ? `g${l.group}` : `i${i}`; groups.set(k, [...(groups.get(k) ?? []), l]); });
  return [...groups.values()].map((ls) => {
    const f = ls[0]!;
    const side = f.mainSide ?? 'debit';
    const total = ls.reduce((s, l) => s + l.amount, 0);
    return blankRow({
      account: side === 'debit' ? f.debitAccount : f.creditAccount,
      debit: side === 'debit' ? money(total) : '', credit: side === 'credit' ? money(total) : '',
      partner: (side === 'debit' ? f.partnerCode : f.creditPartnerCode) || headPartner,
      description: f.description ?? '', employee: f.employee ?? '', department: f.department ?? '', contract: f.contract ?? '', costItem: f.costItem ?? '',
      case: f.case ?? '', project: f.project ?? '', capitalSource: f.capitalSource ?? '', cashflowCode: f.cashflowCode ?? '',
      taxCode: f.taxCode ?? '', taxAmount: f.taxAmount ? money(f.taxAmount) : '', invoiceDate: f.invoiceDate ?? '', invoiceNo: f.invoiceNo ?? '', invoiceSerial: f.invoiceSerial ?? '',
      invoiceForm: f.invoiceForm ?? '', invoicePartnerName: f.invoicePartnerName ?? '', invoicePartnerTaxCode: f.invoicePartnerTaxCode ?? '',
      counters: ls.map((l, j) => ({
        ...base({ account: side === 'debit' ? l.creditAccount : l.debitAccount, partner: (side === 'debit' ? l.creditPartnerCode : l.partnerCode) || headPartner, description: l.description ?? '', employee: l.employee ?? '', department: l.department ?? '', contract: l.contract ?? '', costItem: l.costItem ?? '' }),
        // Đối ứng đầu tiên mang cả tiền thuế của dòng (lúc ghi trừ ra thành cặp thuế riêng).
        amount: money(l.amount + (j === 0 ? l.taxAmount ?? 0 : 0)),
      })),
    });
  });
}

export type ManualVoucherFormProps = {
  existing?: ExistingVoucher;
  initial?: VoucherTemplateInput;
  onClose: () => void;
  onSaved: (docNo: string, docDate: string, addNew: boolean) => void;
};
