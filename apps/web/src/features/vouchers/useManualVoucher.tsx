/** Trạng thái và thao tác của phiếu kế toán (hook). */
import { downloadCsv } from '@/lib/csv';
import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { VoucherInput, VoucherLine } from '@ketoan/contracts';
import { api } from '@/lib/api';
import { money, today } from '@/lib/format';
import { useBranches } from '@/components/filters';
import { ListPicker } from '@/components/pickers';
import { VOUCHER_META } from './VoucherForm';
import { useSignatures } from './Signatures';
import { parseAmount, showAmount } from './CashVoucherForm';
import { useVoucherSave } from '@/components/voucher/VoucherModal';
import { useDimension } from '@/components/voucher/lookups';
import { type ManualVoucherFormProps, type Account, type TaxCode, type Reason, type Dimension, type Row, rowsFromLines, type Counter, blankRow, needOf, base, amountOf, sideOf } from './manual-voucher-common';

/** Trạng thái và thao tác của phiếu kế toán: dòng Nợ / Có, đối ứng, ghi phiếu. */
export function useManualVoucher({ existing, initial, onClose, onSaved }: ManualVoucherFormProps) {
  const qc = useQueryClient();
  const meta = VOUCHER_META.manual;
  const p = existing?.payload ?? initial;
  const pv = p as Partial<VoucherInput> | undefined;
  const cancelled = existing?.status === 'cancelled';
  const dis = cancelled || existing?.canModify === false;

  const { data: branches } = useBranches();
  const { data: accounts = [] } = useQuery({ queryKey: ['accounts', 'posting'], queryFn: () => api.get<Account[]>('/api/v1/accounts', { postingOnly: true }), staleTime: 60_000 });
  const { data: taxCodes = [] } = useQuery({ queryKey: ['tax-codes'], queryFn: () => api.get<TaxCode[]>('/api/v1/tax-codes'), staleTime: 60_000 });
  const { data: reasons = [] } = useQuery({ queryKey: ['reasons'], queryFn: () => api.get<Reason[]>('/api/v1/posting/reasons'), staleTime: 60_000 });
  const employees = useDimension('employee') as Dimension[];
  const costItems = useDimension('cost_item') as Dimension[];
  const departments = useDimension('department') as Dimension[];
  const contracts = useDimension('contract') as Dimension[];
  const accountMap = useMemo(() => new Map(accounts.map((a) => [a.code, a])), [accounts]);
  const reasonList = reasons.filter((r) => (r.kind === 'receipt' || r.kind === 'payment') && (r.isActive || r.code === pv?.reasonCode));

  const [h, setH] = useState({
    docNo: existing?.docNo ?? '',
    branchCode: p?.branchCode || branches?.find((b) => b.isActive)?.code || '',
    docDate: (existing?.payload.docDate ?? today()) as string,
    reasonCode: pv?.reasonCode ?? '',
    employeeCode: pv?.employeeCode ?? '',
    description: p?.description ?? '',
  });
  const set = (patch: Partial<typeof h>) => setH((x) => ({ ...x, ...patch }));
  const branchCode = h.branchCode || branches?.find((b) => b.isActive)?.code || '';
  const [rows, setRows] = useState<Row[]>(() => rowsFromLines(p?.lines ?? [], p?.partnerCode ?? ''));
  const [activeKey, setActiveKey] = useState<number | null>(rows[0]?.key ?? null);
  const [activeCounter, setActiveCounter] = useState<number | null>(null);
  const signatures = useSignatures(existing && !cancelled ? existing.id : undefined).data;
  const active = rows.find((r) => r.key === activeKey) ?? null;
  const employeeName = employees.find((e) => e.code === h.employeeCode)?.name ?? '';

  const setRow = (key: number, patch: Partial<Row>) => setRows((xs) => xs.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  const setCounter = (rowKey: number, key: number, patch: Partial<Counter>) =>
    setRows((xs) => xs.map((x) => (x.key === rowKey ? { ...x, counters: x.counters.map((c) => (c.key === key ? { ...c, ...patch } : c)) } : x)));

  /** Thêm chi tiết phiếu (lưới trên): dòng trống mang diễn giải, nhân viên của đầu phiếu. */
  const addRow = () => { const r = blankRow({ description: h.description, employee: h.employeeCode }); setRows((xs) => [...xs, r]); setActiveKey(r.key); };
  const removeRow = (key: number | null) => key !== null && setRows((xs) => xs.filter((x) => x.key !== key));
  /** Thêm tài khoản đối ứng cho dòng đang chọn: số tiền còn thiếu, thông tin lấy theo dòng. */
  const addCounter = () => {
    if (!active) return setProblem('Chọn một dòng ở lưới trên trước');
    const left = needOf(active) - active.counters.reduce((s, c) => s + parseAmount(c.amount), 0);
    const c: Counter = { ...base({ partner: active.partner, description: active.description, employee: active.employee, department: active.department, contract: active.contract, costItem: active.costItem }), amount: left > 0 ? money(left) : '' };
    setRow(active.key, { counters: [...active.counters, c] });
    setActiveCounter(c.key);
  };
  const removeCounter = (key: number | null) => { if (active && key !== null) setRow(active.key, { counters: active.counters.filter((c) => c.key !== key) }); };

  const needs = (code: string) => accountMap.get(code);
  const check = (): string | null => {
    if (!branchCode) return 'Bạn chưa chọn chi nhánh';
    if (!rows.length) return 'Phiếu chưa có chi tiết';
    for (const [i, r] of rows.entries()) {
      const row = `Dòng ${i + 1}: `;
      if (!r.account) return `${row}tài khoản không được phép để trống.`;
      const acc = needs(r.account);
      if (!acc) return `${row}tài khoản không có trong danh mục`;
      if (parseAmount(r.debit) && parseAmount(r.credit)) return `${row}bạn chỉ được phép nhập số tiền nợ hoặc có`;
      if (!amountOf(r)) return `${row}chưa nhập số tiền`;
      if (parseAmount(r.taxAmount) && !r.taxCode) return `${row}bạn chưa chọn loại thuế.`;
      if ((acc.trackPartner || acc.isDebt || acc.normalSide === 'both') && !r.partner) return `${row}tài khoản bắt buộc phải chọn đối tượng`;
      if (acc.trackDepartment && departments.length && !r.department) return `${row}tài khoản bắt buộc phải chọn bộ phận`;
      if (acc.trackCostItem && costItems.length && !r.costItem) return `${row}tài khoản này bắt buộc phải chọn khoản mục`;
      if (acc.trackContract && contracts.length && !r.contract) return `${row}tài khoản bắt buộc phải chọn hợp đồng`;
      if (!r.counters.length) return `${row}chưa có tài khoản đối ứng`;
      for (const c of r.counters) {
        if (!c.account) return `${row}tài khoản đối ứng không được phép để trống.`;
        const ca = needs(c.account);
        if (!ca) return `${row}tài khoản đối ứng ${c.account} không có trong danh mục`;
        if (!parseAmount(c.amount)) return `${row}tài khoản đối ứng ${c.account} chưa nhập số tiền`;
        if ((ca.trackPartner || ca.isDebt || ca.normalSide === 'both') && !c.partner) return `${row}tài khoản đối ứng ${c.account} bắt buộc phải chọn đối tượng`;
      }
      const sum = r.counters.reduce((s, c) => s + parseAmount(c.amount), 0);
      const tax = parseAmount(r.taxAmount);
      if (Math.round(sum) !== Math.round(needOf(r))) {
        return tax
          ? `${row}phiếu chưa cân — tổng tài khoản đối ứng (${money(sum, { blankZero: false })}) phải bằng số tiền của dòng + tiền thuế (${money(amountOf(r), { blankZero: false })} + ${money(tax, { blankZero: false })} = ${money(needOf(r), { blankZero: false })})`
          : `${row}phiếu chưa cân — tổng tài khoản đối ứng (${money(sum, { blankZero: false })}) phải bằng số tiền của dòng (${money(amountOf(r), { blankZero: false })})`;
      }
      if (tax && parseAmount(r.counters[0]!.amount) < tax) return `${row}tài khoản đối ứng đầu tiên (${r.counters[0]!.account}) phải chứa được tiền thuế ${money(tax, { blankZero: false })}`;
    }
    return null;
  };

  const body = (): VoucherInput => {
    const reason = reasons.find((r) => r.code === h.reasonCode);
    const lines: VoucherLine[] = [];
    rows.forEach((r, g) => {
      const side = sideOf(r);
      r.counters.forEach((c, j) => {
        lines.push({
          debitAccount: side === 'debit' ? r.account : c.account,
          creditAccount: side === 'debit' ? c.account : r.account,
          // Đối ứng đầu tiên gồm cả tiền thuế → cặp chính ghi phần chưa thuế; máy chủ ghi cặp thuế (Nợ TK thuế / Có đối ứng).
          amount: parseAmount(c.amount) - (j === 0 ? parseAmount(r.taxAmount) : 0),
          description: c.description || r.description,
          partnerCode: (side === 'debit' ? r.partner : c.partner) || undefined,
          creditPartnerCode: (side === 'debit' ? c.partner : r.partner) || undefined,
          employee: r.employee || undefined, department: r.department || undefined, contract: r.contract || undefined, costItem: r.costItem || undefined,
          case: r.case || undefined, project: r.project || undefined, capitalSource: r.capitalSource || undefined, cashflowCode: r.cashflowCode || undefined,
          // Thuế, hoá đơn của dòng đi theo cặp đầu tiên.
          taxCode: j === 0 ? r.taxCode || undefined : undefined,
          taxAmount: j === 0 ? parseAmount(r.taxAmount) : 0,
          invoiceNo: j === 0 ? r.invoiceNo || undefined : undefined, invoiceSerial: j === 0 ? r.invoiceSerial || undefined : undefined,
          invoiceForm: j === 0 ? r.invoiceForm || undefined : undefined, invoiceDate: j === 0 ? r.invoiceDate || undefined : undefined,
          invoicePartnerName: j === 0 ? r.invoicePartnerName || undefined : undefined, invoicePartnerTaxCode: j === 0 ? r.invoicePartnerTaxCode || undefined : undefined,
          group: g, mainSide: side,
        });
      });
    });
    return {
      docType: 'manual', branchCode, docDate: h.docDate,
      docNo: existing ? undefined : h.docNo.trim() || undefined,
      description: h.description.trim() || reason?.name || meta.title,
      counterparty: existing?.payload.counterparty ?? '',
      partnerCode: existing?.payload.partnerCode,
      reference: existing?.payload.reference ?? '',
      reasonCode: h.reasonCode || undefined,
      employeeCode: h.employeeCode || undefined,
      purpose: existing?.payload.purpose,
      dueDate: existing?.payload.dueDate,
      settle: existing?.payload.settle,
      lines,
    };
  };

  const { doSave, doDelete, saving, error, setProblem } = useVoucherSave({
    existing, check, docDate: h.docDate, onSaved, onClose,
    confirm: 'Bạn có chắc chắn muốn Ghi phiếu này không?',
    invalidate: [['documents']],
    submit: () => (existing ? api.put<{ docNo: string }>(`/api/v1/vouchers/${existing.id}`, body()) : api.post<{ docNo: string }>('/api/v1/vouchers', body())),
  });
  const exportRows = () => {
    const head = ['Tài khoản', 'PS Có', 'PS Nợ', 'Đối tượng', 'Loại thuế', 'Mã số thuế', 'Tiền Thuế', 'Ngày Hóa Đơn', 'Tk đối ứng', 'Số Hóa Đơn', 'Số seri', 'Mẫu hóa đơn', 'Đối tượng thuế VAT', 'Nhân viên', 'Diễn giải', 'Bộ phận', 'Hợp đồng', 'Khoản mục'];
    const data = rows.map((r) => [r.account, parseAmount(r.credit), parseAmount(r.debit), r.partner, r.taxCode, r.invoicePartnerTaxCode, parseAmount(r.taxAmount), r.invoiceDate, r.counters.map((c) => c.account).join(', '),
      r.invoiceNo, r.invoiceSerial, r.invoiceForm, r.invoicePartnerName, r.employee, r.description, r.department, r.contract, r.costItem]);
    downloadCsv(`${meta.title} ${existing?.docNo ?? ''}.csv`.replace(/\s+\./, '.'), head, data);
  };

  const totalDebit = rows.reduce((s, r) => s + parseAmount(r.debit), 0);
  const totalCredit = rows.reduce((s, r) => s + parseAmount(r.credit), 0);
  const money2 = (r: Row, f: 'debit' | 'credit' | 'taxAmount') => (
    <input className="input num" inputMode="numeric" value={r[f]} disabled={dis} onChange={(e) => setRow(r.key, { [f]: e.target.value })} onBlur={() => setRow(r.key, { [f]: showAmount(r[f]) })} />
  );
  const text = (r: Row, f: 'description' | 'invoiceNo' | 'invoiceSerial' | 'invoiceForm' | 'invoicePartnerName' | 'invoicePartnerTaxCode', cls = 'input') => (
    <input className={cls} value={r[f]} disabled={dis} onChange={(e) => setRow(r.key, { [f]: e.target.value })} />
  );
  const dim = (value: string, list: Dimension[], onChange: (v: string) => void) => <ListPicker items={list.filter((d) => d.isActive || d.code === value)} value={value} disabled={dis} hideName onChange={onChange} />;
  const counterSide = active ? (sideOf(active) === 'debit' ? 'credit' : 'debit') : 'credit';
  return {
    existing, dis, saving, doSave, signatures, branches, exportRows, doDelete, onClose, error, h, set, reasonList, employees,
    employeeName, branchCode, addRow, activeKey, removeRow, rows, setActiveKey, setRow, money2, taxCodes, text, dim,
    departments, contracts, costItems, totalCredit, totalDebit, active, addCounter, activeCounter, removeCounter,
    counterSide, setActiveCounter, setCounter, cancelled,
  };
}
