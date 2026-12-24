/** Dựng bút toán từ phiếu nhập tay và phiếu số dư đầu kỳ. */
import { VOUCHER_MONEY, fromCents, isMoneyAccountFor, toCents, type DimensionKind, type OpeningInput, type VoucherInput } from '@ketoan/contracts';
import { Errors } from '../../core/errors.js';
import type { Account } from '../../db/types.js';
import type { DraftLine } from '../ledger/ledger.types.js';
import { isProfitLossAccount } from '../closing/closing.service.js';
import type { ManualType } from './voucher-types.js';

/** Nội dung đã chuẩn hoá của một chứng từ nhập tay, đủ để lưu và ghi sổ. */
export interface ManualDoc {
  docType: ManualType;
  branchCode: string;
  docDate: string;
  docNo?: string;
  description: string;
  /** Đối tượng chung của chứng từ (ghi lên thân bút toán). */
  partnerCode?: string;
  /** Lý do thu / chi ghi lên bút toán. */
  reasonCode?: string;
  total: number;
  /** Nội dung gốc lưu lại để mở sửa. */
  payload: Record<string, unknown>;
  /** Mọi mã đối tượng xuất hiện trong chứng từ (để tra một lần). */
  partnerCodes: string[];
  /** Các khoản công nợ phiếu này thanh toán (undefined = không đụng tới đối trừ đã có). */
  settle?: { debtItemId: string; amount: number }[];
  buildLines(ctx: BuildContext): DraftLine[];
  /** Hoá đơn GTGT kê trên các dòng (ghi vào sổ hoá đơn). */
  taxInvoices?(ctx: BuildContext): TaxInvoiceDraft[];
}

/** Danh mục đã nạp sẵn để kiểm tra và dựng dòng sổ cái. */
export interface BuildContext {
  accounts: Map<string, Account>;
  /** mã đối tượng → id */
  partners: Map<string, string>;
  /** loại chiều phân tích → các mã đang dùng */
  dims: Record<DimensionKind, Set<string>>;
  taxCodes: Map<string, { code: string; rate: number; direction: string; accountCode: string | null; reportGroup: string }>;
  /** Mã lý do đang dùng. */
  reasons: Set<string>;
}

interface TaxInvoiceDraft {
  direction: 'input' | 'output';
  invoiceNo: string;
  serial: string;
  form: string;
  date: string;
  partnerName: string;
  partnerTaxCode: string;
  description: string;
  amount: number;
  tax: number;
  taxCode: string;
  rate: number;
  reportGroup: string;
}

const tracksPartner = (a: Account | undefined) => Boolean(a && (a.track_partner || a.is_debt || a.normal_side === 'both'));

/** Tên gọi từng chiều phân tích trong thông báo lỗi và cờ tương ứng trên tài khoản. */
const DIM_RULES = [
  { field: 'costItem', kind: 'cost_item', flag: 'track_cost_item', label: 'khoản mục' },
  { field: 'department', kind: 'department', flag: 'track_department', label: 'bộ phận' },
  { field: 'contract', kind: 'contract', flag: 'track_contract', label: 'hợp đồng' },
  { field: 'employee', kind: 'employee', flag: 'track_employee', label: 'nhân viên' },
  { field: 'case', kind: 'case', flag: 'track_case', label: 'vụ việc' },
  { field: 'project', kind: 'project', flag: 'track_project', label: 'dự án' },
  { field: 'capitalSource', kind: 'capital_source', flag: 'track_capital_source', label: 'nguồn vốn' },
] as const;

/**
 * Phiếu thu / chi / báo có / báo nợ / phiếu kế toán → chứng từ nhập tay.
 *
 * Mỗi dòng phiếu sinh một cặp Nợ/Có theo số tiền CHƯA thuế. Dòng có thuế sinh thêm một cặp thuế:
 *   thuế đầu vào: Nợ TK thuế (133…) / Có TK Có của dòng     (chi tiền mua dịch vụ có hoá đơn)
 *   thuế đầu ra : Nợ TK Nợ của dòng / Có TK thuế (3331…)    (thu tiền có xuất hoá đơn)
 */
export function fromVoucher(input: VoucherInput): ManualDoc {
  const rule = VOUCHER_MONEY[input.docType];
  return {
    docType: input.docType,
    branchCode: input.branchCode,
    docDate: input.docDate,
    docNo: input.docNo,
    description: input.description,
    partnerCode: input.partnerCode,
    reasonCode: input.reasonCode || undefined,
    total: fromCents(input.lines.reduce((s, l) => s + toCents(l.amount) + toCents(l.taxAmount ?? 0), 0)),
    payload: input,
    settle: input.settle,
    partnerCodes: [input.partnerCode ?? '', ...input.lines.flatMap((l) => [l.partnerCode ?? '', l.creditPartnerCode ?? ''])],
    buildLines({ accounts, partners, dims, taxCodes, reasons }) {
      const problems: string[] = [];
      if (input.reasonCode && !reasons.has(input.reasonCode)) problems.push(`Lý do "${input.reasonCode}" không tồn tại`);
      const lines: DraftLine[] = [];
      let pairNo = 0;
      input.lines.forEach((l, i) => {
        const row = `Dòng ${i + 1}`;
        if (l.debitAccount === l.creditAccount) problems.push(`${row}: tài khoản Nợ và Có trùng nhau`);
        if (rule && !isMoneyAccountFor(input.docType, rule.side === 'debit' ? l.debitAccount : l.creditAccount)) problems.push(`${row}: ${rule.label}`);

        // Chiều phân tích: mã phải có trong danh mục; tài khoản bật theo dõi chiều nào thì chiều đó bắt buộc
        // (với điều kiện đơn vị đã khai danh mục của chiều đó).
        const lineDims: Record<string, string> = {};
        for (const r of DIM_RULES) {
          // Dòng chưa chọn nhân viên: lấy nhân viên ở đầu phiếu.
          const code = r.field === 'employee' ? l.employee || input.employeeCode : l[r.field];
          if (code) {
            if (!dims[r.kind].has(code)) problems.push(`${row}: mã ${r.label} "${code}" không có trong danh mục`);
            lineDims[r.field] = code;
          } else if (dims[r.kind].size > 0) {
            // Chỉ bắt buộc khi đơn vị ĐÃ khai danh mục của chiều này (chưa khai thì chưa dùng chiều đó).
            const need = [l.debitAccount, l.creditAccount].find((acc) => accounts.get(acc)?.[r.flag]);
            if (need) problems.push(`${row}: tài khoản ${need} bắt buộc phải chọn ${r.label}`);
          }
        }
        if (l.cashflowCode) lineDims.cashflow = l.cashflowCode;

        const partnerId = partners.get(l.partnerCode || input.partnerCode || '') ?? null;
        const creditPartnerId = l.creditPartnerCode ? partners.get(l.creditPartnerCode) ?? null : partnerId;
        const description = l.description || input.description;
        const side = (accountCode: string, debit: number, credit: number, part: DraftLine['part'], taxCode: string | null): DraftLine => ({
          accountCode, debit, credit, pairNo, part, taxCode, description,
          partnerId: tracksPartner(accounts.get(accountCode)) ? (credit > 0 ? creditPartnerId : partnerId) : null,
          dims: lineDims,
        });
        pairNo += 1;
        lines.push(side(l.debitAccount, l.amount, 0, 'other', l.taxCode ?? null), side(l.creditAccount, 0, l.amount, 'other', l.taxCode ?? null));

        // Thuế GTGT của dòng.
        const taxAmount = l.taxAmount ?? 0;
        if (taxAmount > 0 && !l.taxCode) problems.push(`${row}: bạn chưa chọn loại thuế.`);
        if (l.taxCode) {
          const tax = taxCodes.get(l.taxCode);
          if (!tax) problems.push(`${row}: loại thuế "${l.taxCode}" không có trong danh mục`);
          else if (taxAmount > 0) {
            if (!tax.accountCode) problems.push(`${row}: loại thuế ${l.taxCode} chưa khai tài khoản thuế`);
            else {
              pairNo += 1;
              if (tax.direction === 'input') lines.push(side(tax.accountCode, taxAmount, 0, 'tax', l.taxCode), side(l.creditAccount, 0, taxAmount, 'tax', l.taxCode));
              else lines.push(side(l.debitAccount, taxAmount, 0, 'tax', l.taxCode), side(tax.accountCode, 0, taxAmount, 'tax', l.taxCode));
            }
          }
        }
      });
      if (problems.length) throw Errors.validation('Phiếu chưa hợp lệ', problems);
      return lines;
    },
    // Mỗi dòng có loại thuế và số hoá đơn là một hoá đơn trên bảng kê (đầu vào hoặc đầu ra theo loại thuế).
    taxInvoices({ taxCodes }) {
      return input.lines
        .filter((l) => l.taxCode && l.invoiceNo && taxCodes.has(l.taxCode))
        .map((l) => {
          const tax = taxCodes.get(l.taxCode!)!;
          return {
            direction: tax.direction === 'input' ? ('input' as const) : ('output' as const),
            invoiceNo: l.invoiceNo!,
            serial: l.invoiceSerial ?? '',
            form: l.invoiceForm ?? '',
            date: l.invoiceDate ?? input.docDate,
            partnerName: l.invoicePartnerName || input.counterparty || '',
            partnerTaxCode: l.invoicePartnerTaxCode ?? '',
            description: l.description || input.description,
            amount: l.amount,
            tax: l.taxAmount ?? 0,
            taxCode: tax.code,
            rate: tax.rate,
            reportGroup: tax.reportGroup,
          };
        });
    },
  };
}

/** Số dư đầu kỳ → chứng từ nhập tay: mỗi dòng một bên; chênh lệch (nếu có) đưa vào tài khoản cân đối. */
export function fromOpening(input: OpeningInput): ManualDoc {
  const debit = input.lines.reduce((s, l) => s + toCents(l.debit), 0);
  const credit = input.lines.reduce((s, l) => s + toCents(l.credit), 0);
  return {
    docType: 'opening',
    branchCode: input.branchCode,
    docDate: input.docDate,
    docNo: input.docNo,
    description: input.description || 'Số dư đầu kỳ',
    total: fromCents(Math.max(debit, credit)),
    payload: input,
    partnerCodes: input.lines.map((l) => l.partnerCode ?? ''),
    buildLines({ accounts, partners }) {
      // Doanh thu, chi phí (loại 5–8) và 911 không có số dư đầu kỳ: lãi lỗ luỹ kế trước khi dùng phần mềm nhập vào 4212.
      const profitLoss = [...new Set([...input.lines.map((l) => l.accountCode), input.balancingAccount ?? ''].filter(isProfitLossAccount))];
      if (profitLoss.length) {
        throw Errors.validation(`Tài khoản ${profitLoss.join(', ')} là doanh thu, chi phí hoặc xác định kết quả, không có số dư đầu kỳ. Lãi, lỗ luỹ kế trước ngày bắt đầu dùng phần mềm nhập vào 4212 (lợi nhuận năm nay) hoặc 4211 (năm trước).`, profitLoss);
      }
      const diff = debit - credit;
      if (diff !== 0 && !input.balancingAccount) {
        throw Errors.validation(`Tổng Dư Nợ (${fromCents(debit)}) khác tổng Dư Có (${fromCents(credit)}), lệch ${fromCents(Math.abs(diff))}. Kiểm tra lại, hoặc nhập "Tài khoản cân đối" để ghi phần chênh lệch.`);
      }
      // Mỗi dòng một số cặp riêng: số dư đầu không có tài khoản đối ứng.
      const lines: DraftLine[] = input.lines.map((l, i) => ({
        accountCode: l.accountCode,
        debit: l.debit,
        credit: l.credit,
        pairNo: i + 1,
        part: 'other' as const,
        partnerId: tracksPartner(accounts.get(l.accountCode)) ? partners.get(l.partnerCode ?? '') ?? null : null,
        description: 'Số dư đầu kỳ',
      }));
      if (diff !== 0) {
        lines.push({ accountCode: input.balancingAccount!, debit: diff < 0 ? fromCents(-diff) : 0, credit: diff > 0 ? fromCents(diff) : 0, pairNo: lines.length + 1, part: 'other', description: 'Cân đối số dư đầu kỳ' });
      }
      return lines;
    },
  };
}
