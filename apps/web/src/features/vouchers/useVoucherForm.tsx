/** Trạng thái và thao tác của form phiếu (hook). */
import { workBranch } from '@/lib/workBranch';
import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useBankAccounts } from '../catalog/BankAccountsPage';
import { VOUCHER_MONEY, fillPeriodText, isMoneyAccountFor, type VoucherInput, type VoucherTemplateInput } from '@ketoan/contracts';
import { api } from '@/lib/api';
import { money, today } from '@/lib/format';
import { useBranches } from '@/components/filters';
import { useViewAgain } from '@/components/ui';
import { useSignatures } from './Signatures';
import { ListPicker } from '@/components/pickers';
import { type VoucherFormProps, VOUCHER_META, type Account, type TaxCode, useDimension, type LineDraft, blankLine, type OpenItem, parseAmount, type Dimension, showAmount } from './voucher-form-common';

/** Trạng thái và thao tác của form phiếu: dòng định khoản, hoá đơn thuế, ghi phiếu. */
export function useVoucherForm({ type, existing, initial, template, onClose, onSaved }: VoucherFormProps) {
  const qc = useQueryClient();
  const meta = VOUCHER_META[type];
  /** Phiếu có một tài khoản tiền chung cho cả phiếu (thu, chi, báo có, báo nợ). */
  const cash = VOUCHER_MONEY[type] !== null;
  /** Phía tài khoản tiền của phiếu. */
  const moneySide: 'debit' | 'credit' = VOUCHER_MONEY[type]?.side ?? 'debit';
  const counterSide: 'debit' | 'credit' = moneySide === 'debit' ? 'credit' : 'debit';
  const p: (Omit<VoucherTemplateInput, 'name' | 'docType' | 'isActive'> & { docDate?: string }) | undefined = existing?.payload ?? template?.voucher ?? initial;
  const [tpl, setTpl] = useState({ code: template?.code ?? '', name: template?.name ?? '', isActive: template?.isActive ?? true });
  const cancelled = existing?.status === 'cancelled';
  /** Đã huỷ, hoặc phiếu của người khác mà mình không có quyền sửa. */
  const readOnly = cancelled || existing?.canModify === false;

  const { data: branches } = useBranches();
  const { data: accounts = [] } = useQuery({ queryKey: ['accounts', 'posting'], queryFn: () => api.get<Account[]>('/api/v1/accounts', { postingOnly: true }), staleTime: 60_000 });
  const { data: taxCodes = [] } = useQuery({ queryKey: ['tax-codes'], queryFn: () => api.get<TaxCode[]>('/api/v1/tax-codes'), staleTime: 60_000 });
  const costItems = useDimension('cost_item').data ?? [];
  const departments = useDimension('department').data ?? [];
  const contracts = useDimension('contract').data ?? [];
  const employees = useDimension('employee').data ?? [];
  const banks = useBankAccounts().data ?? [];
  const cases = useDimension('case').data ?? [];
  const projects = useDimension('project').data ?? [];
  const capitalSources = useDimension('capital_source').data ?? [];
  const accountMap = useMemo(() => new Map(accounts.map((a) => [a.code, a])), [accounts]);
  const moneyAccounts = useMemo(() => (cash ? accounts.filter((a) => isMoneyAccountFor(type, a.code)) : []), [accounts, cash, type]);

  const [h, setH] = useState({
    branchCode: p?.branchCode ?? workBranch.get(),
    docDate: p?.docDate ?? today(),
    description: p?.description ?? '',
    counterparty: p?.counterparty ?? '',
    partnerCode: p?.partnerCode ?? '',
    reference: p?.reference ?? '',
    moneyAccount: p?.lines[0] ? (moneySide === 'debit' ? p.lines[0].debitAccount : p.lines[0].creditAccount) : '',
  });
  const [lines, setLines] = useState<LineDraft[]>(
    p?.lines.length
      ? p.lines.map((l) => ({
          ...blankLine(),
          debit: l.debitAccount, credit: l.creditAccount, amount: l.amount ? money(l.amount) : '', description: l.description ?? '', creditPartner: l.creditPartnerCode ?? '',
          costItem: l.costItem ?? '', department: l.department ?? '', contract: l.contract ?? '', employee: l.employee ?? '', case: l.case ?? '', project: l.project ?? '', capitalSource: l.capitalSource ?? '', cashflowCode: l.cashflowCode ?? '',
          taxCode: l.taxCode ?? '', taxAmount: l.taxAmount ? money(l.taxAmount) : '', invoiceNo: l.invoiceNo ?? '', invoiceSerial: l.invoiceSerial ?? '',
          invoiceDate: l.invoiceDate ?? '', invoicePartnerName: l.invoicePartnerName ?? '', invoicePartnerTaxCode: l.invoicePartnerTaxCode ?? '',
        }))
      : [blankLine()],
  );
  const [showDims, setShowDims] = useState(Boolean(p?.lines.some((l) => l.costItem || l.department || l.contract || l.employee || l.case || l.project || l.capitalSource || l.cashflowCode)));
  const [showTax, setShowTax] = useState(Boolean(p?.lines.some((l) => l.taxCode || l.invoiceNo)));
  const [dueDate, setDueDate] = useState(existing?.payload.dueDate ?? '');
  /** Khoản công nợ phiếu này thanh toán: id khoản → số tiền (chuỗi đang gõ). */
  const [settle, setSettle] = useState<Record<string, string>>(Object.fromEntries((existing?.payload.settle ?? []).map((s) => [s.debtItemId, money(s.amount)])));
  const [showSettle, setShowSettle] = useState(Boolean(existing?.payload.settle?.length));
  const signatures = useSignatures(existing && existing.status !== 'cancelled' ? existing.id : undefined).data;
  const set = (patch: Partial<typeof h>) => setH((x) => ({ ...x, ...patch }));
  const setLine = (i: number, patch: Partial<LineDraft>) => setLines((xs) => xs.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const branchCode = h.branchCode || branches?.find((b) => b.isActive)?.code || '';

  const partnerQ = useQuery({
    queryKey: ['partners', 'pick', h.partnerCode],
    queryFn: () => api.get<{ code: string; name: string }[]>('/api/v1/partners', { search: h.partnerCode, pageSize: 20 }),
    enabled: h.partnerCode.length >= 2,
    staleTime: 30_000,
  });
  const partnerName = partnerQ.data?.find((x) => x.code === h.partnerCode)?.name;
  // Khoản công nợ còn mở của đối tượng mà phiếu tiền này có thể thanh toán: phiếu thu trả khoản ghi Nợ, phiếu chi trả khoản ghi Có.
  const settleSide = moneySide === 'debit' ? 'debit' : 'credit';
  const openItemsQ = useQuery({
    queryKey: ['debt-items', 'settle', h.partnerCode, settleSide],
    queryFn: () => api.get<OpenItem[]>('/api/v1/debt-items', { partnerCode: h.partnerCode, side: settleSide, status: 'all', pageSize: 500 }),
    enabled: cash && !template && showSettle && Boolean(partnerName),
  });
  const openItems = (openItemsQ.data ?? []).filter((i) => i.remaining > 0 || settle[i.id]);
  const settleTotal = Object.values(settle).reduce((s, x) => s + parseAmount(x), 0);

  /** Hai tài khoản thật của một dòng (đã ghép tài khoản tiền chung của phiếu). */
  const accountsOf = (l: LineDraft) => [cash && moneySide === 'debit' ? h.moneyAccount : l.debit, cash && moneySide === 'credit' ? h.moneyAccount : l.credit].map((c) => accountMap.get(c.trim()));
  const filled = lines.filter((l) => l.debit || l.credit || parseAmount(l.amount));
  const subtotal = filled.reduce((s, l) => s + parseAmount(l.amount), 0);
  const taxTotal = filled.reduce((s, l) => s + parseAmount(l.taxAmount), 0);
  const total = subtotal + taxTotal;
  const needsPartner = filled.some((l) => accountsOf(l).some((a) => a?.trackPartner || a?.isDebt));
  // Chiều phân tích chỉ bắt buộc khi đơn vị đã khai danh mục của chiều đó.
  const need = (l: LineDraft, flag: 'trackCostItem' | 'trackDepartment' | 'trackContract' | 'trackEmployee' | 'trackCase' | 'trackProject' | 'trackCapitalSource', list: Dimension[]) => list.length > 0 && accountsOf(l).some((a) => a?.[flag]);
  const dimsVisible = showDims || filled.some((l) => need(l, 'trackCostItem', costItems) || need(l, 'trackDepartment', departments) || need(l, 'trackContract', contracts) || need(l, 'trackEmployee', employees) || need(l, 'trackCase', cases) || need(l, 'trackProject', projects) || need(l, 'trackCapitalSource', capitalSources));

  /** Chọn loại thuế: tự tính tiền thuế theo thuế suất nếu ô tiền thuế đang trống. */
  const pickTax = (i: number, code: string) => {
    const l = lines[i]!;
    const rate = taxCodes.find((t) => t.code === code)?.rate ?? 0;
    setLine(i, { taxCode: code, taxAmount: code ? (parseAmount(l.taxAmount) ? l.taxAmount : showAmount(String(Math.round((parseAmount(l.amount) * rate) / 100)))) : '' });
  };

  const body = (): VoucherInput => ({
    docType: type,
    branchCode,
    docDate: h.docDate,
    description: template ? h.description : fillPeriodText(h.description, h.docDate),
    counterparty: h.counterparty,
    partnerCode: h.partnerCode || undefined,
    reference: h.reference,
    purpose: existing?.payload.purpose,
    dueDate: dueDate || undefined,
    settle: cash && !template && (showSettle || existing?.payload.settle) ? Object.entries(settle).map(([debtItemId, s]) => ({ debtItemId, amount: parseAmount(s) })).filter((s) => s.amount > 0) : undefined,
    lines: filled.map((l) => ({
      debitAccount: cash && moneySide === 'debit' ? h.moneyAccount : l.debit.trim(),
      creditAccount: cash && moneySide === 'credit' ? h.moneyAccount : l.credit.trim(),
      amount: parseAmount(l.amount),
      description: template ? l.description : fillPeriodText(l.description, h.docDate),
      creditPartnerCode: l.creditPartner.trim() || undefined,
      costItem: l.costItem.trim() || undefined,
      department: l.department.trim() || undefined,
      contract: l.contract.trim() || undefined,
      employee: l.employee.trim() || undefined,
      case: l.case.trim() || undefined,
      project: l.project.trim() || undefined,
      capitalSource: l.capitalSource.trim() || undefined,
      cashflowCode: l.cashflowCode || undefined,
      taxCode: l.taxCode || undefined,
      taxAmount: parseAmount(l.taxAmount),
      invoiceNo: l.invoiceNo.trim() || undefined,
      invoiceSerial: l.invoiceSerial.trim() || undefined,
      invoiceDate: l.invoiceDate || undefined,
      invoicePartnerName: l.invoicePartnerName.trim() || undefined,
      invoicePartnerTaxCode: l.invoicePartnerTaxCode.trim() || undefined,
    })),
  });

  const viewAgain = useViewAgain();
  const save = useMutation({
    mutationFn: async () => {
      if (template) {
        const { docType, docDate: _d, docNo: _n, ...v } = body();
        await api.put(`/api/v1/voucher-templates/${encodeURIComponent(tpl.code)}`, { ...v, docType, name: tpl.name, isActive: tpl.isActive, branchCode: h.branchCode });
        return { docNo: tpl.code };
      }
      return existing ? api.put<{ docNo: string }>(`/api/v1/vouchers/${existing.id}`, body()) : api.post<{ docNo: string }>('/api/v1/vouchers', body());
    },
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['voucher-templates'] });
      void qc.invalidateQueries({ queryKey: ['documents'] });
      void qc.invalidateQueries({ queryKey: ['document'] });
      if (existing || (template && !template.isNew)) viewAgain[1](); else onSaved(r.docNo, h.docDate);
    },
  });
  const cancel = useMutation({
    mutationFn: (reason: string) => api.post('/api/v1/documents/cancel', { docKey: existing!.docKey, reason }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['documents'] }); onClose(); },
  });

  const canSave = template
    ? tpl.code.trim() && tpl.name.trim() && h.description.trim() && filled.length > 0 && (!cash || h.moneyAccount)
    : !readOnly && branchCode && h.description.trim() && filled.length > 0 && subtotal > 0 && (!cash || h.moneyAccount);
  const accName = (code: string) => (code ? accountMap.get(code)?.name ?? 'Chưa có trong danh mục tài khoản chi tiết' : '');
  const cols = (cash ? 1 : 2) + 3;
  const dimInput = (i: number, l: LineDraft, field: 'costItem' | 'department' | 'contract' | 'employee' | 'case' | 'project' | 'capitalSource', label: string, list: Dimension[], listId: string, required: boolean) => (
    <label className="sub-field">
      <span>{label}{required ? ' *' : ''}</span>
      <ListPicker items={list.filter((d) => d.isActive || d.code === l[field])} value={l[field]} disabled={readOnly} onChange={(v) => setLine(i, { [field]: v })} placeholder={list.length ? 'Bấm để chọn' : 'Chưa khai danh mục'} />
    </label>
  );
  return {
    viewAgain, existing, readOnly, template, meta, cancelled, initial, onClose, cancel, type, signatures, branches, canSave,
    save, tpl, setTpl, h, branchCode, set, needsPartner, partnerName, dueDate, setDueDate, cash, moneyAccounts, banks,
    dimsVisible, showDims, setShowDims, showTax, setShowTax, showSettle, setShowSettle, lines, counterSide, setLine, accName,
    setLines, cols, dimInput, costItems, need, departments, contracts, employees, cases, projects, capitalSources, pickTax,
    taxCodes, subtotal, taxTotal, total, openItemsQ, openItems, settle, setSettle, settleTotal,
  };
}
