/** Lưới dòng Nợ / Có của phiếu kế toán. */
import { Plus, Trash2 } from 'lucide-react';
import { money } from '@/lib/format';
import { AccountPicker, PartnerPicker } from '@/components/pickers';
import { type ExistingVoucher } from './VoucherForm';
import { parseAmount } from './CashVoucherForm';
import type { Row, TaxCode, Dimension } from './manual-voucher-common';

/** Lưới dòng Nợ / Có của phiếu kế toán. */
export function ManualVoucherLines({ rows, activeKey, setActiveKey, dis, removeRow, setRow, addRow, money2, existing, taxCodes, text, dim, employees, departments, contracts, costItems, totalCredit, totalDebit }: {
  rows: Row[];
  activeKey: number | null;
  setActiveKey: React.Dispatch<React.SetStateAction<number | null>>;
  dis: boolean;
  removeRow: (key: number | null) => false | void;
  setRow: (key: number, patch: Partial<Row>) => void;
  addRow: () => void;
  money2: (r: Row, f: "debit" | "credit" | "taxAmount") => JSX.Element;
  existing: ExistingVoucher | undefined;
  taxCodes: TaxCode[];
  text: (r: Row, f: "description" | "invoiceNo" | "invoiceSerial" | "invoiceForm" | "invoicePartnerName" | "invoicePartnerTaxCode", cls?: string) => JSX.Element;
  dim: (value: string, list: Dimension[], onChange: (v: string) => void) => JSX.Element;
  employees: Dimension[];
  departments: Dimension[];
  contracts: Dimension[];
  costItems: Dimension[];
  totalCredit: number;
  totalDebit: number;
}) {
  return (
    <div className="voucher-form-grid-wrap" style={{ maxHeight: '30vh', minHeight: 120 }}>
            <table className="voucher-form-grid">
              <thead>
                <tr>
                  <th className="voucher-form-act" /><th style={{ minWidth: 90 }}>Tài khoản</th><th className="voucher-form-act" />
                  <th style={{ minWidth: 110 }}>PS Có</th><th style={{ minWidth: 110 }}>PS Nợ</th><th style={{ minWidth: 110 }}>Đối tượng</th>
                  <th style={{ minWidth: 80 }}>Loại thuế</th><th style={{ minWidth: 100 }}>Mã số thuế</th><th style={{ minWidth: 100 }}>Tiền Thuế</th><th style={{ minWidth: 120 }}>Ngày Hóa Đơn</th>
                  <th style={{ minWidth: 110 }}>Tk đối ứng</th><th style={{ minWidth: 100 }}>Số Hóa Đơn</th><th style={{ minWidth: 90 }}>Số seri</th><th style={{ minWidth: 90 }}>Mẫu hóa đơn</th>
                  <th style={{ minWidth: 150 }}>Đối tượng thuế VAT</th><th style={{ minWidth: 100 }}>Nhân viên</th><th style={{ minWidth: 260 }}>Diễn giải</th><th style={{ minWidth: 100 }}>Bộ phận</th>
                  <th style={{ minWidth: 100 }}>Hợp đồng</th><th style={{ minWidth: 100 }}>Khoản mục</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.key} className={activeKey === r.key ? 'active' : undefined} onFocus={() => setActiveKey(r.key)} onClick={() => setActiveKey(r.key)}>
                    <td className="voucher-form-act"><button disabled={dis} title="Xóa" onClick={() => removeRow(r.key)}><Trash2 size={14} className="text-bad" /></button></td>
                    <td><AccountPicker postingOnly hideName className="input mono" value={r.account} disabled={dis} onChange={(v) => setRow(r.key, { account: v })} /></td>
                    <td className="voucher-form-act"><button disabled={dis} title="Thêm" onClick={addRow}><Plus size={14} className="text-ok" /></button></td>
                    <td>{money2(r, 'credit')}</td>
                    <td>{money2(r, 'debit')}</td>
                    <td><PartnerPicker activeOnly={!existing} hideName value={r.partner} disabled={dis} onChange={(v) => setRow(r.key, { partner: v })} /></td>
                    <td>
                      <select className="select input" value={r.taxCode} disabled={dis} onChange={(e) => setRow(r.key, { taxCode: e.target.value })}>
                        <option value="" />
                        {taxCodes.filter((t) => t.isActive || t.code === r.taxCode).map((t) => <option key={t.code} value={t.code}>{t.code}</option>)}
                      </select>
                    </td>
                    <td>{text(r, 'invoicePartnerTaxCode', 'input mono')}</td>
                    <td>{money2(r, 'taxAmount')}</td>
                    <td><input type="date" className="input" value={r.invoiceDate} disabled={dis} onChange={(e) => setRow(r.key, { invoiceDate: e.target.value })} /></td>
                    <td className="mono ro">{r.counters.map((c) => c.account).filter(Boolean).join(', ')}</td>
                    <td>{text(r, 'invoiceNo', 'input mono')}</td>
                    <td>{text(r, 'invoiceSerial', 'input mono')}</td>
                    <td>{text(r, 'invoiceForm', 'input mono')}</td>
                    <td>{text(r, 'invoicePartnerName')}</td>
                    <td>{dim(r.employee, employees, (v) => setRow(r.key, { employee: v }))}</td>
                    <td>{text(r, 'description')}</td>
                    <td>{dim(r.department, departments, (v) => setRow(r.key, { department: v }))}</td>
                    <td>{dim(r.contract, contracts, (v) => setRow(r.key, { contract: v }))}</td>
                    <td>{dim(r.costItem, costItems, (v) => setRow(r.key, { costItem: v }))}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td className="voucher-form-act" /><td className="num">{rows.length}</td><td className="voucher-form-act" />
                  <td className="num">{money(totalCredit, { blankZero: false })}</td><td className="num">{money(totalDebit, { blankZero: false })}</td>
                  <td colSpan={2} /><td /><td className="num">{rows.some((r) => parseAmount(r.taxAmount)) ? money(rows.reduce((s, r) => s + parseAmount(r.taxAmount), 0)) : ''}</td>
                  <td colSpan={11} />
                </tr>
              </tfoot>
            </table>
          </div>
  );
}
