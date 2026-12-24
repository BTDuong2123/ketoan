/** Trạng thái và thao tác của phiếu thu / chi (hook). */
import { downloadCsv } from '@/lib/csv';
import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { VOUCHER_MONEY, isMoneyAccountFor, type VoucherInput } from '@ketoan/contracts';
import { api } from '@/lib/api';
import { money, today } from '@/lib/format';
import { useBranches } from '@/components/filters';
import { ListPicker } from '@/components/pickers';
import { useBankAccounts } from '../catalog/BankAccountsPage';
import { VOUCHER_META } from './VoucherForm';
import { useSignatures } from './Signatures';
import { useVoucherSave } from '@/components/voucher/VoucherModal';
import { useDimension } from '@/components/voucher/lookups';
import { type CashVoucherFormProps, type Account, type TaxCode, type Reason, type Row, blankRow, type PartnerInfo, parseAmount, showAmount, type Dimension } from './cash-voucher-common';

/** Trạng thái và thao tác của phiếu thu / chi: dòng chi tiết, tính tiền, ghi phiếu. */
export function useCashVoucher({ type, existing, initial, onClose, onSaved }: CashVoucherFormProps) {
  const qc = useQueryClient();
  const meta = VOUCHER_META[type];
  const moneySide = VOUCHER_MONEY[type]!.side;
  /** Phiếu thu, báo có: dòng nhập cột Có. Phiếu chi, báo nợ: dòng nhập cột Nợ. */
  const lineSide: 'debit' | 'credit' = moneySide === 'debit' ? 'credit' : 'debit';
  const isBank = type === 'bank_receipt' || type === 'bank_payment';
  const p = existing?.payload ?? initial;
  /** Phiếu đang mở hoặc phiếu được copy: có đủ các ô đầu phiếu (bút toán mẫu thì không có). */
  const pv = p as Partial<VoucherInput> | undefined;
  const cancelled = existing?.status === 'cancelled';
  const readOnly = cancelled || existing?.canModify === false;

  const { data: branches } = useBranches();
  const { data: accounts = [] } = useQuery({ queryKey: ['accounts', 'posting'], queryFn: () => api.get<Account[]>('/api/v1/accounts', { postingOnly: true }), staleTime: 60_000 });
  const { data: taxCodes = [] } = useQuery({ queryKey: ['tax-codes'], queryFn: () => api.get<TaxCode[]>('/api/v1/tax-codes'), staleTime: 60_000 });
  const { data: reasons = [] } = useQuery({ queryKey: ['reasons'], queryFn: () => api.get<Reason[]>('/api/v1/posting/reasons'), staleTime: 60_000 });
  const employees = useDimension('employee');
  const costItems = useDimension('cost_item');
  const departments = useDimension('department');
  const contracts = useDimension('contract');
  const banks = useBankAccounts().data ?? [];
  const accountMap = useMemo(() => new Map(accounts.map((a) => [a.code, a])), [accounts]);
  const moneyAccounts = useMemo(() => accounts.filter((a) => isMoneyAccountFor(type, a.code)), [accounts, type]);
  const reasonKind = moneySide === 'debit' ? 'receipt' : 'payment';
  const reasonList = reasons.filter((r) => r.kind === reasonKind && (r.isActive || r.code === pv?.reasonCode));

  const [h, setH] = useState({
    docNo: existing?.docNo ?? '',
    branchCode: p?.branchCode || branches?.find((b) => b.isActive)?.code || '',
    docDate: (existing?.payload.docDate ?? today()) as string,
    moneyAccount: p?.lines[0] ? (moneySide === 'debit' ? p.lines[0].debitAccount : p.lines[0].creditAccount) : '',
    amount: p ? money(p.lines.reduce((s, l) => s + l.amount + (l.taxAmount ?? 0), 0)) : '',
    reasonCode: pv?.reasonCode ?? '',
    employeeCode: pv?.employeeCode ?? '',
    partnerCode: p?.partnerCode ?? '',
    partnerName: pv?.partnerName ?? '',
    phone: pv?.phone ?? '',
    address: pv?.address ?? '',
    counterparty: p?.counterparty ?? '',
    description: p?.description ?? '',
  });
  const set = (patch: Partial<typeof h>) => setH((x) => ({ ...x, ...patch }));
  const branchCode = h.branchCode || branches?.find((b) => b.isActive)?.code || '';
  const [rows, setRows] = useState<Row[]>(() =>
    (p?.lines ?? []).map((l) =>
      blankRow({
        account: lineSide === 'credit' ? l.creditAccount : l.debitAccount,
        amount: l.amount ? money(l.amount) : '', partner: l.partnerCode ?? '', creditPartner: l.creditPartnerCode ?? '', cashflowCode: l.cashflowCode ?? '', description: l.description ?? '',
        taxCode: l.taxCode ?? '', employee: l.employee ?? '', taxAmount: l.taxAmount ? money(l.taxAmount) : '', invoiceDate: l.invoiceDate ?? '', costItem: l.costItem ?? '',
        invoiceNo: l.invoiceNo ?? '', invoiceSerial: l.invoiceSerial ?? '', invoiceForm: l.invoiceForm ?? '', invoicePartnerName: l.invoicePartnerName ?? '', invoicePartnerTaxCode: l.invoicePartnerTaxCode ?? '',
        department: l.department ?? '', contract: l.contract ?? '', case: l.case ?? '', project: l.project ?? '', capitalSource: l.capitalSource ?? '',
        settleItemId: l.settleItemId ?? '', settleDocNo: l.settleDocNo ?? '', settleDocDate: l.settleDocDate ?? '', settleTotal: l.settleTotal ?? null, settleRemaining: l.settleRemaining ?? null,
      }),
    ),
  );
  const [activeKey, setActiveKey] = useState<number | null>(null);
  const [finding, setFinding] = useState(false);
  const signatures = useSignatures(existing && !cancelled ? existing.id : undefined).data;
  const setRow = (key: number, patch: Partial<Row>) => setRows((xs) => xs.map((x) => (x.key === key ? { ...x, ...patch } : x)));

  // Khách hàng / nhà cung cấp: chọn mã thì điền Tên KH, Người nộp (người đại diện), Điện thoại, Địa chỉ.
  const partnerQ = useQuery({
    queryKey: ['partners', 'pick', h.partnerCode],
    queryFn: () => api.get<PartnerInfo[]>('/api/v1/partners', { search: h.partnerCode, pageSize: 20 }),
    enabled: h.partnerCode.length >= 2,
    staleTime: 30_000,
  });
  const pickPartner = async (code: string) => {
    set({ partnerCode: code });
    if (!code) return set({ partnerCode: '', partnerName: '', phone: '', address: '' });
    const list = await qc.fetchQuery({ queryKey: ['partners', 'pick', code], queryFn: () => api.get<PartnerInfo[]>('/api/v1/partners', { search: code, pageSize: 20 }), staleTime: 30_000 });
    const x = list.find((r) => r.code === code);
    if (x) set({ partnerCode: code, partnerName: x.name, counterparty: x.contactName || x.name, phone: x.mobile || x.phone || '', address: x.address || '' });
  };
  const partnerName = h.partnerName || partnerQ.data?.find((x) => x.code === h.partnerCode)?.name || '';
  const employeeName = employees.find((e) => e.code === h.employeeCode)?.name ?? '';

  const total = rows.reduce((s, r) => s + parseAmount(r.amount), 0);
  const taxTotal = rows.reduce((s, r) => s + parseAmount(r.taxAmount), 0);

  /** Thêm chi tiết phiếu: tài khoản theo lý do, số tiền bằng số tiền đầu phiếu, đối tượng / nhân viên / diễn giải theo đầu phiếu. */
  const addRow = () => {
    const r = blankRow({
      account: reasons.find((x) => x.code === h.reasonCode)?.counterAccount ?? '',
      amount: h.amount, partner: h.partnerCode, employee: h.employeeCode, description: h.description,
    });
    setRows((xs) => [...xs, r]);
    setActiveKey(r.key);
  };
  const removeRow = (key: number | null) => key !== null && setRows((xs) => xs.filter((x) => x.key !== key));

  const pickTax = (r: Row, code: string) => {
    const rate = taxCodes.find((t) => t.code === code)?.rate ?? 0;
    setRow(r.key, { taxCode: code, taxAmount: code ? (parseAmount(r.taxAmount) ? r.taxAmount : showAmount(String(Math.round((parseAmount(r.amount) * rate) / 100)))) : '' });
  };

  /** Kiểm tra trước khi ghi, theo thứ tự và lời báo của form phiếu thu chi. */
  const check = (): string | null => {
    if (!branchCode) return 'Bạn chưa chọn chi nhánh';
    if (!h.moneyAccount) return `${moneySide === 'debit' ? 'Tài khoản nợ' : 'Tài khoản có'} không được để trống`;
    if (!accountMap.has(h.moneyAccount)) return 'Tài khoản không có trong danh mục';
    if (employees.length > 0 && !h.employeeCode) return 'Bạn chưa chọn nhân viên';
    if (rows.length === 0) return 'Phiếu chưa có chi tiết';
    for (const [i, r] of rows.entries()) {
      const row = `Dòng ${i + 1}: `;
      if (!r.account) return `${row}tài khoản không được phép để trống`;
      const acc = accountMap.get(r.account);
      if (!acc) return `${row}tài khoản không có trong danh mục`;
      if (!parseAmount(r.amount)) return `${row}chưa nhập số tiền ${lineSide === 'credit' ? 'Có' : 'Nợ'}`;
      if (r.settleRemaining && parseAmount(r.amount) > r.settleRemaining) return `${row}số tiền phải nhỏ hơn hoặc bằng số tiền còn nợ trên hóa đơn`;
      if (parseAmount(r.taxAmount) > 0 && !r.taxCode) return `${row}bạn chưa chọn loại thuế.`;
      if ((acc.trackPartner || acc.isDebt || acc.normalSide === 'both') && !(r.partner || h.partnerCode)) return `${row}tài khoản bắt buộc phải chọn đối tượng`;
      if (acc.trackCostItem && costItems.length && !r.costItem) return `${row}tài khoản này bắt buộc phải chọn khoản mục`;
      if (acc.trackContract && contracts.length && !r.contract) return `${row}tài khoản bắt buộc phải chọn hợp đồng`;
      if (acc.trackDepartment && departments.length && !r.department) return `${row}tài khoản bắt buộc phải chọn bộ phận`;
    }
    if (Math.round(parseAmount(h.amount)) !== Math.round(total + taxTotal)) return `Số tiền trên phiếu (${money(parseAmount(h.amount), { blankZero: false })}) phải bằng tổng tiền chi tiết cộng tiền thuế (${money(total + taxTotal, { blankZero: false })})`;
    return null;
  };

  // Phiếu cũ thanh toán công nợ không qua dòng (chọn khoản công nợ riêng): giữ nguyên các khoản đó khi ghi lại.
  const legacySettle = existing?.payload.settle && !existing.payload.lines.some((l) => l.settleItemId) ? existing.payload.settle : undefined;
  const body = (): VoucherInput => {
    const reason = reasons.find((r) => r.code === h.reasonCode);
    const settleMap = new Map<string, number>();
    for (const r of rows) if (r.settleItemId) settleMap.set(r.settleItemId, (settleMap.get(r.settleItemId) ?? 0) + parseAmount(r.amount));
    return {
      docType: type,
      branchCode,
      docDate: h.docDate,
      docNo: existing ? undefined : h.docNo.trim() || undefined,
      description: h.description.trim() || reason?.name || meta.title,
      counterparty: h.counterparty,
      partnerCode: h.partnerCode || undefined,
      reference: existing?.payload.reference ?? '',
      reasonCode: h.reasonCode || undefined,
      employeeCode: h.employeeCode || undefined,
      partnerName: partnerName || undefined,
      phone: h.phone || undefined,
      address: h.address || undefined,
      purpose: existing?.payload.purpose,
      dueDate: existing?.payload.dueDate,
      settle: legacySettle ?? [...settleMap].map(([debtItemId, amount]) => ({ debtItemId, amount })),
      lines: rows.map((r) => ({
        debitAccount: lineSide === 'debit' ? r.account : h.moneyAccount,
        creditAccount: lineSide === 'credit' ? r.account : h.moneyAccount,
        amount: parseAmount(r.amount),
        description: r.description,
        partnerCode: r.partner || undefined,
        creditPartnerCode: r.creditPartner || undefined,
        costItem: r.costItem || undefined, department: r.department || undefined, contract: r.contract || undefined, employee: r.employee || undefined,
        case: r.case || undefined, project: r.project || undefined, capitalSource: r.capitalSource || undefined, cashflowCode: r.cashflowCode || undefined,
        taxCode: r.taxCode || undefined, taxAmount: parseAmount(r.taxAmount), invoiceNo: r.invoiceNo || undefined, invoiceSerial: r.invoiceSerial || undefined,
        invoiceForm: r.invoiceForm || undefined, invoiceDate: r.invoiceDate || undefined, invoicePartnerName: r.invoicePartnerName || undefined, invoicePartnerTaxCode: r.invoicePartnerTaxCode || undefined,
        settleItemId: r.settleItemId || undefined, settleDocNo: r.settleDocNo || undefined, settleDocDate: r.settleDocDate || undefined,
        settleTotal: r.settleTotal ?? undefined, settleRemaining: r.settleRemaining ?? undefined,
      })),
    };
  };

  const { doSave, doDelete, saving, error, setProblem } = useVoucherSave({
    existing, check, docDate: h.docDate, onSaved, onClose,
    confirm: 'Bạn có chắc chắn muốn Ghi phiếu này không?',
    invalidate: [['documents']],
    submit: () => (existing ? api.put<{ docNo: string }>(`/api/v1/vouchers/${existing.id}`, body()) : api.post<{ docNo: string }>('/api/v1/vouchers', body())),
  });

  /** Xuất lưới chi tiết ra tệp Excel (CSV). */
  const exportRows = () => {
    const head = ['Tài khoản', 'Nợ', 'Có', 'Đối tượng', 'Mã lưu chuyển tiền tệ', 'Diễn giải', 'Thuế', 'Nhân viên', 'Tiền thuế', 'Ngày HĐ', 'Khoản mục', 'Số HĐ', 'Số seri', 'Mẫu HĐ', 'Đối tượng thuế VAT', 'Mã số thuế', 'Số hóa đơn', 'Ngày hóa đơn', 'Tổng tiền HĐ', 'Số còn nợ', 'Bộ phận', 'Hợp đồng'];
    const body = rows.map((r) => {
      const amt = parseAmount(r.amount);
      return [r.account, lineSide === 'debit' ? amt : 0, lineSide === 'credit' ? amt : 0, r.partner, r.cashflowCode, r.description, r.taxCode, r.employee, parseAmount(r.taxAmount), r.invoiceDate, r.costItem,
        r.invoiceNo, r.invoiceSerial, r.invoiceForm, r.invoicePartnerName, r.invoicePartnerTaxCode, r.settleDocNo, r.settleDocDate, r.settleTotal ?? '', r.settleRemaining ?? '', r.department, r.contract];
    });
    downloadCsv(`${meta.title} ${existing?.docNo ?? ''}.csv`.replace(/\s+\./, '.'), head, body);
  };

  const dis = readOnly;
  const amountCell = (r: Row, side: 'debit' | 'credit') =>
    side === lineSide
      ? <input className="input num" inputMode="numeric" value={r.amount} disabled={dis} onChange={(e) => setRow(r.key, { amount: e.target.value })} onBlur={() => setRow(r.key, { amount: showAmount(r.amount) })} />
      : <input className="input num" value="" disabled tabIndex={-1} />;
  const dimCell = (r: Row, field: 'costItem' | 'department' | 'contract' | 'employee', list: Dimension[]) => (
    <ListPicker items={list.filter((d) => d.isActive || d.code === r[field])} value={r[field]} disabled={dis} onChange={(v) => setRow(r.key, { [field]: v })} hideName />
  );
  const text = (r: Row, field: 'description' | 'invoiceNo' | 'invoiceSerial' | 'invoiceForm' | 'invoicePartnerName' | 'invoicePartnerTaxCode', cls = 'input') => (
    <input className={cls} value={r[field]} disabled={dis} onChange={(e) => setRow(r.key, { [field]: e.target.value })} />
  );
  return {
    meta, existing, dis, saving, doSave, type, signatures, banks, branches, exportRows, doDelete, onClose, error, h, set,
    moneySide, accountMap, moneyAccounts, isBank, setFinding, setProblem, reasonList, employees, pickPartner, branchCode,
    employeeName, partnerName, addRow, activeKey, removeRow, rows, setActiveKey, setRow, amountCell, text, pickTax, taxCodes,
    dimCell, costItems, departments, contracts, lineSide, total, taxTotal, cancelled, finding, setRows,
  };
}
