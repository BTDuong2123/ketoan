/** Các khối giao diện của phiếu thu / chi: đầu phiếu, lưới dòng, tìm chứng từ. */
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FileSearch, Plus, Trash2 } from 'lucide-react';
import { api, errorText } from '@/lib/api';
import { date as showDate, money } from '@/lib/format';
import { BranchPicker } from '@/components/filters';
import { AccountPicker, ListPicker, PartnerPicker } from '@/components/pickers';
import { CASHFLOW_CODES, type ExistingVoucher } from './VoucherForm';
import { C, L } from '@/components/voucher/VoucherModal';
import { Alert, Button } from '@/components/ui';
import type { BankAccount } from '../catalog/BankAccountsPage';
import { type OpenItem, type Account, type Reason, type Dimension, showAmount, type Row, type TaxCode } from './cash-voucher-common';

/** Chọn chứng từ còn nợ của đối tượng (phiếu thu: khoản phải thu; phiếu chi: khoản phải trả). */
export function FindDocuments({ partnerCode, side, taken, onClose, onPick }: { partnerCode: string; side: 'debit' | 'credit'; taken: Set<string>; onClose: () => void; onPick: (items: OpenItem[]) => void }) {
  const q = useQuery({ queryKey: ['debt-items', 'find', partnerCode, side], queryFn: () => api.get<OpenItem[]>('/api/v1/debt-items', { partnerCode, side, status: 'open', pageSize: 500 }) });
  const items = (q.data ?? []).filter((i) => !taken.has(i.id));
  const [picked, setPicked] = useState<Set<string>>(new Set());
  return (
    <div className="modal-mask" style={{ zIndex: 95 }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" style={{ width: 'min(900px, 100%)' }}>
        <div className="modal-head">Chọn chứng từ chưa thanh toán — {partnerCode}</div>
        <div className="modal-body" style={{ display: 'block' }}>
          {q.isLoading ? <div className="muted">Đang tải…</div> : q.error ? <Alert tone="bad">{errorText(q.error)}</Alert> : !items.length ? <div className="muted">Không còn chứng từ nào chưa thanh toán.</div> : (
            <div style={{ maxHeight: '55vh', overflow: 'auto' }}>
              <table className="voucher-form-grid">
                <thead>
                  <tr>
                    <th className="voucher-form-act"><input type="checkbox" checked={items.every((i) => picked.has(i.id))} onChange={(e) => setPicked(e.target.checked ? new Set(items.map((i) => i.id)) : new Set())} /></th>
                    <th>Số hóa đơn</th><th>Ngày hóa đơn</th><th>Hạn TT</th><th>Tài khoản</th><th>Diễn giải</th><th>Tổng tiền HĐ</th><th>Số còn nợ</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((i) => (
                    <tr key={i.id} onClick={() => setPicked((s) => { const n = new Set(s); if (n.has(i.id)) n.delete(i.id); else n.add(i.id); return n; })}>
                      <td className="voucher-form-act"><input type="checkbox" checked={picked.has(i.id)} readOnly /></td>
                      <td className="mono ro">{i.docNo}</td><td className="ro">{showDate(i.docDate)}</td><td className="ro">{showDate(i.dueDate)}</td><td className="mono ro">{i.accountCode}</td>
                      <td className="ro">{i.description}</td><td className="num ro">{money(i.amount)}</td><td className="num ro">{money(i.remaining)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <div className="modal-foot">
          <Button onClick={onClose}>Đóng</Button>
          <Button variant="primary" disabled={!picked.size} onClick={() => onPick(items.filter((i) => picked.has(i.id)))}>Chọn</Button>
        </div>
      </div>
    </div>
  );
}

/** Đầu phiếu thu / chi. */
export function CashVoucherHeader({ h, dis, existing, set, moneySide, accountMap, moneyAccounts, isBank, banks, setFinding, setProblem, reasonList, employees, pickPartner, branchCode, employeeName, partnerName }: {
  h: { docNo: string; branchCode: string; docDate: string; moneyAccount: string; amount: string; reasonCode: string; employeeCode: string; partnerCode: string; partnerName: string; phone: string; address: string; counterparty: string; description: string; };
  dis: boolean;
  existing: ExistingVoucher | undefined;
  set: (patch: Partial<{ docNo: string; branchCode: string; docDate: string; moneyAccount: string; amount: string; reasonCode: string; employeeCode: string; partnerCode: string; partnerName: string; phone: string; address: string; counterparty: string; description: string; }>) => void;
  moneySide: "debit" | "credit";
  accountMap: Map<string, Account>;
  moneyAccounts: Account[];
  isBank: boolean;
  banks: BankAccount[];
  setFinding: React.Dispatch<React.SetStateAction<boolean>>;
  setProblem: React.Dispatch<React.SetStateAction<string | null>>;
  reasonList: Reason[];
  employees: Dimension[];
  pickPartner: (code: string) => Promise<void>;
  branchCode: string;
  employeeName: string;
  partnerName: string;
}) {
  return (
    <div className="voucher-form-head-grid">
            <L c={1} r={1} req>Số chứng từ</L>
            <C c={1} r={1}><input className="input mono" value={h.docNo} disabled={dis || Boolean(existing)} placeholder="Tự cấp khi ghi" onChange={(e) => set({ docNo: e.target.value })} /></C>
            <L c={1} r={2} req>Ngày chứng từ</L>
            <C c={1} r={2}><input type="date" className="input" style={{ fontWeight: 700 }} value={h.docDate} disabled={dis} onChange={(e) => set({ docDate: e.target.value })} /></C>
            <L c={1} r={3} req>{moneySide === 'debit' ? 'Tài khoản nợ' : 'Tài khoản có'}</L>
            <C c={1} r={3}>
              <select className="select input" value={h.moneyAccount} disabled={dis} onChange={(e) => set({ moneyAccount: e.target.value })} title={accountMap.get(h.moneyAccount)?.name}>
                <option value="" />
                {moneyAccounts.map((a) => <option key={a.code} value={a.code}>{a.code} — {a.name}</option>)}
              </select>
            </C>
            <L c={1} r={4}>Tiền tệ</L>
            <C c={1} r={4} pair>
              <select className="select input" value="VND" disabled><option value="VND">VND</option></select>
              <input className="input num" value="1,0000" disabled />
            </C>
            <L c={1} r={5} req>Số tiền</L>
            <C c={1} r={5} pair>
              <input className="input num" inputMode="numeric" value={h.amount} disabled={dis} placeholder="0" onChange={(e) => set({ amount: e.target.value })} onBlur={() => set({ amount: showAmount(h.amount) })} />
              <input className="input num" value={showAmount(h.amount) || '0'} disabled />
            </C>
            {isBank && <L c={1} r={6} req>Ngân hàng</L>}
            <C c={1} r={6} pair>
              {isBank ? (
                <select className="select input" value={banks.find((b) => b.accountCode === h.moneyAccount && b.isActive)?.code ?? ''} disabled={dis} onChange={(e) => { const b = banks.find((x) => x.code === e.target.value); if (b) set({ moneyAccount: b.accountCode }); }}>
                  <option value="" />
                  {banks.filter((b) => b.isActive).map((b) => <option key={b.code} value={b.code}>{b.code} — {b.bankName} {b.accountNo}</option>)}
                </select>
              ) : <span />}
              <Button size="sm" disabled={dis} onClick={() => (h.partnerCode ? setFinding(true) : setProblem('Bạn phải chọn đối tượng (KH/NCC) trước khi chọn phiếu thanh toán kèm theo'))}><FileSearch size={14} /> Tìm chứng từ</Button>
            </C>

            <L c={2} r={1}>Lý do</L>
            <C c={2} r={1}><ListPicker items={reasonList.map((r) => ({ code: r.code, name: r.name }))} value={h.reasonCode} disabled={dis} onChange={(v) => set({ reasonCode: v })} /></C>
            <L c={2} r={2} req={employees.length > 0}>Nhân viên</L>
            <C c={2} r={2}><ListPicker items={employees.filter((e) => e.isActive || e.code === h.employeeCode)} value={h.employeeCode} disabled={dis} hideName onChange={(v) => set({ employeeCode: v })} /></C>
            <L c={2} r={3}>Khách hàng</L>
            <C c={2} r={3}><PartnerPicker activeOnly={!existing} value={h.partnerCode} disabled={dis} hideName onChange={(v) => void pickPartner(v)} /></C>
            <L c={2} r={4}>Điện thoại</L>
            <C c={2} r={4}><input className="input" value={h.phone} disabled={dis} onChange={(e) => set({ phone: e.target.value })} /></C>
            <L c={2} r={5}>Địa chỉ</L>
            <C c={2} r={5} wide><input className="input" value={h.address} disabled={dis} onChange={(e) => set({ address: e.target.value })} /></C>
            <L c={2} r={6}>Diễn giải</L>
            <C c={2} r={6} wide><input className="input" value={h.description} disabled={dis} onChange={(e) => set({ description: e.target.value })} /></C>

            <L c={3} r={1}>Chi nhánh</L>
            <C c={3} r={1}><BranchPicker activeOnly value={branchCode} disabled={dis || Boolean(existing)} onChange={(c) => set({ branchCode: c })} /></C>
            <L c={3} r={2}>Tên NV</L>
            <C c={3} r={2}><input className="input" value={employeeName} disabled /></C>
            <L c={3} r={3}>Tên KH</L>
            <C c={3} r={3}><input className="input" value={partnerName} disabled={dis} onChange={(e) => set({ partnerName: e.target.value })} /></C>
            <L c={3} r={4}>{moneySide === 'debit' ? 'Người nộp' : 'Người nhận'}</L>
            <C c={3} r={4}><input className="input" value={h.counterparty} disabled={dis} onChange={(e) => set({ counterparty: e.target.value })} /></C>
          </div>
  );
}

/** Lưới dòng chi tiết phiếu thu / chi. */
export function CashVoucherLines({ rows, activeKey, setActiveKey, dis, addRow, removeRow, setRow, amountCell, existing, text, pickTax, taxCodes, dimCell, employees, costItems, departments, contracts, lineSide, total, taxTotal }: {
  rows: Row[];
  activeKey: number | null;
  setActiveKey: React.Dispatch<React.SetStateAction<number | null>>;
  dis: boolean;
  addRow: () => void;
  removeRow: (key: number | null) => false | void;
  setRow: (key: number, patch: Partial<Row>) => void;
  amountCell: (r: Row, side: "debit" | "credit") => JSX.Element;
  existing: ExistingVoucher | undefined;
  text: (r: Row, field: "description" | "invoiceNo" | "invoiceSerial" | "invoiceForm" | "invoicePartnerName" | "invoicePartnerTaxCode", cls?: string) => JSX.Element;
  pickTax: (r: Row, code: string) => void;
  taxCodes: TaxCode[];
  dimCell: (r: Row, field: "costItem" | "department" | "contract" | "employee", list: Dimension[]) => JSX.Element;
  employees: Dimension[];
  costItems: Dimension[];
  departments: Dimension[];
  contracts: Dimension[];
  lineSide: "debit" | "credit";
  total: number;
  taxTotal: number;
}) {
  return (
    <div className="voucher-form-grid-wrap">
            <table className="voucher-form-grid">
              <thead>
                <tr>
                  <th className="voucher-form-act" /><th className="voucher-form-act" />
                  <th style={{ minWidth: 90 }}>Tài khoản</th><th style={{ minWidth: 110 }}>Nợ</th><th style={{ minWidth: 110 }}>Có</th><th style={{ minWidth: 110 }}>Đối tượng</th>
                  <th style={{ minWidth: 120 }}>Mã lưu chuyển tiền tệ</th><th style={{ minWidth: 300 }}>Diễn giải</th><th style={{ minWidth: 90 }}>Thuế</th><th style={{ minWidth: 100 }}>Nhân viên</th>
                  <th style={{ minWidth: 100 }}>Tiền thuế</th><th style={{ minWidth: 120 }}>Ngày HĐ</th><th style={{ minWidth: 100 }}>Khoản mục</th><th style={{ minWidth: 100 }}>Số HĐ</th>
                  <th style={{ minWidth: 90 }}>Số seri</th><th style={{ minWidth: 90 }}>Mẫu HĐ</th><th style={{ minWidth: 160 }}>Đối tượng thuế VAT</th><th style={{ minWidth: 110 }}>Mã số thuế</th>
                  <th style={{ minWidth: 120 }}>Số hóa đơn</th><th style={{ minWidth: 100 }}>Ngày hóa đơn</th><th style={{ minWidth: 110 }}>Tổng tiền HĐ</th><th style={{ minWidth: 110 }}>Số còn nợ</th>
                  <th style={{ minWidth: 100 }}>Bộ phận</th><th style={{ minWidth: 100 }}>Hợp đồng</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.key} className={activeKey === r.key ? 'active' : undefined} onFocus={() => setActiveKey(r.key)} onClick={() => setActiveKey(r.key)}>
                    <td className="voucher-form-act"><button disabled={dis} title="Thêm" onClick={addRow}><Plus size={14} className="text-ok" /></button></td>
                    <td className="voucher-form-act"><button disabled={dis} title="Xóa" onClick={() => removeRow(r.key)}><Trash2 size={14} className="text-bad" /></button></td>
                    <td><AccountPicker postingOnly hideName className="input mono" value={r.account} disabled={dis} onChange={(v) => setRow(r.key, { account: v })} /></td>
                    <td>{amountCell(r, 'debit')}</td>
                    <td>{amountCell(r, 'credit')}</td>
                    <td><PartnerPicker activeOnly={!existing} hideName value={r.partner} disabled={dis} onChange={(v) => setRow(r.key, { partner: v })} /></td>
                    <td>
                      <select className="select input" value={r.cashflowCode} disabled={dis} onChange={(e) => setRow(r.key, { cashflowCode: e.target.value })}>
                        <option value="" />
                        {CASHFLOW_CODES.map(([c, n]) => <option key={c} value={c} title={n}>{c} — {n}</option>)}
                      </select>
                    </td>
                    <td>{text(r, 'description')}</td>
                    <td>
                      <select className="select input" value={r.taxCode} disabled={dis} onChange={(e) => pickTax(r, e.target.value)}>
                        <option value="" />
                        {taxCodes.filter((t) => t.isActive || t.code === r.taxCode).map((t) => <option key={t.code} value={t.code}>{t.code}</option>)}
                      </select>
                    </td>
                    <td>{dimCell(r, 'employee', employees)}</td>
                    <td><input className="input num" inputMode="numeric" value={r.taxAmount} disabled={dis} onChange={(e) => setRow(r.key, { taxAmount: e.target.value })} onBlur={() => setRow(r.key, { taxAmount: showAmount(r.taxAmount) })} /></td>
                    <td><input type="date" className="input" value={r.invoiceDate} disabled={dis} onChange={(e) => setRow(r.key, { invoiceDate: e.target.value })} /></td>
                    <td>{dimCell(r, 'costItem', costItems)}</td>
                    <td>{text(r, 'invoiceNo', 'input mono')}</td>
                    <td>{text(r, 'invoiceSerial', 'input mono')}</td>
                    <td>{text(r, 'invoiceForm', 'input mono')}</td>
                    <td>{text(r, 'invoicePartnerName')}</td>
                    <td>{text(r, 'invoicePartnerTaxCode', 'input mono')}</td>
                    <td className="mono ro">{r.settleDocNo}</td>
                    <td className="ro">{r.settleDocDate ? showDate(r.settleDocDate) : ''}</td>
                    <td className="num ro">{r.settleTotal ? money(r.settleTotal) : ''}</td>
                    <td className="num ro">{r.settleRemaining ? money(r.settleRemaining) : ''}</td>
                    <td>{dimCell(r, 'department', departments)}</td>
                    <td>{dimCell(r, 'contract', contracts)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td className="voucher-form-act" /><td className="voucher-form-act" />
                  <td className="num">{rows.length}</td>
                  <td className="num">{lineSide === 'debit' ? money(total, { blankZero: false }) : ''}</td>
                  <td className="num">{lineSide === 'credit' ? money(total, { blankZero: false }) : ''}</td>
                  <td colSpan={5} />
                  <td className="num">{taxTotal ? money(taxTotal) : ''}</td>
                  <td colSpan={9} />
                  <td className="num">{rows.some((r) => r.settleTotal) ? money(rows.reduce((s, r) => s + (r.settleTotal ?? 0), 0)) : ''}</td>
                  <td className="num">{rows.some((r) => r.settleRemaining) ? money(rows.reduce((s, r) => s + (r.settleRemaining ?? 0), 0)) : ''}</td>
                  <td colSpan={2} />
                </tr>
              </tfoot>
            </table>
          </div>
  );
}
