/** Bảng dòng định khoản của phiếu. */
import { Fragment } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { money } from '@/lib/format';
import { Button } from '@/components/ui';
import { AccountPicker, PartnerPicker } from '@/components/pickers';
import { type LineDraft, type Dimension, type TaxCode, showAmount, CASHFLOW_CODES, blankLine } from './voucher-form-common';

/** Bảng dòng định khoản của phiếu. */
export function VoucherLinesTable({ cash, meta, showTax, lines, counterSide, readOnly, setLine, accName, setLines, dimsVisible, cols, dimInput, costItems, need, departments, contracts, employees, cases, projects, capitalSources, pickTax, taxCodes, h, subtotal, taxTotal, total }: {
  cash: boolean;
  meta: { title: string; code: string; path: string; helpKey: string; party: string; moneyLabel: string; counterLabel: string; };
  showTax: boolean;
  lines: LineDraft[];
  counterSide: "debit" | "credit";
  readOnly: boolean;
  setLine: (i: number, patch: Partial<LineDraft>) => void;
  accName: (code: string) => string;
  setLines: React.Dispatch<React.SetStateAction<LineDraft[]>>;
  dimsVisible: boolean;
  cols: number;
  dimInput: (i: number, l: LineDraft, field: "costItem" | "department" | "contract" | "employee" | "case" | "project" | "capitalSource", label: string, list: Dimension[], listId: string, required: boolean) => JSX.Element;
  costItems: Dimension[];
  need: (l: LineDraft, flag: "trackCostItem" | "trackDepartment" | "trackContract" | "trackEmployee" | "trackCase" | "trackProject" | "trackCapitalSource", list: Dimension[]) => boolean;
  departments: Dimension[];
  contracts: Dimension[];
  employees: Dimension[];
  cases: Dimension[];
  projects: Dimension[];
  capitalSources: Dimension[];
  pickTax: (i: number, code: string) => void;
  taxCodes: TaxCode[];
  h: { branchCode: string; docDate: string; description: string; counterparty: string; partnerCode: string; reference: string; moneyAccount: string; };
  subtotal: number;
  taxTotal: number;
  total: number;
}) {
  return (
    <div style={{ maxHeight: '44vh', overflow: 'auto' }}>
          <table className="voucher-lines">
            <thead>
              <tr>
                {cash ? <th style={{ width: 190 }}>{meta.counterLabel}</th> : <><th style={{ width: 170 }}>TK Nợ</th><th style={{ width: 170 }}>TK Có</th></>}
                <th style={{ width: 170 }} className="num">{showTax ? 'Tiền chưa thuế' : 'Số tiền'}</th><th>Diễn giải dòng</th><th style={{ width: 36 }} />
              </tr>
            </thead>
            <tbody>
              {lines.map((l, i) => (
                <Fragment key={i}>
                  <tr>
                    {(cash ? [counterSide] : (['debit', 'credit'] as const)).map((side) => (
                      <td key={side}>
                        <AccountPicker postingOnly hideName className="input mono" value={l[side]} disabled={readOnly} onChange={(v) => setLine(i, { [side]: v })} placeholder="Bấm để chọn" />
                        <div className="account-name">{accName(l[side])}</div>
                      </td>
                    ))}
                    <td><input className="input num" inputMode="numeric" value={l.amount} disabled={readOnly} onChange={(e) => setLine(i, { amount: e.target.value })} onBlur={() => setLine(i, { amount: showAmount(l.amount) })} placeholder="0" /></td>
                    <td><input className="input" value={l.description} disabled={readOnly} onChange={(e) => setLine(i, { description: e.target.value })} placeholder="Để trống = diễn giải chung" /></td>
                    <td>{!readOnly && lines.length > 1 && <Button variant="ghost" size="sm" title="Xoá dòng" onClick={() => setLines((xs) => xs.filter((_, j) => j !== i))}><Trash2 size={15} /></Button>}</td>
                  </tr>
                  {(dimsVisible || showTax || l.creditPartner) && (
                    <tr className="sub-row">
                      <td colSpan={cols}>
                        <div className="sub-fields">
                          {l.creditPartner && (
                            <label className="sub-field wide" title="Đối tượng riêng của bên Có (cấn trừ, chuyển nợ giữa hai đối tượng)">
                              <span>Đối tượng bên Có</span>
                              <PartnerPicker value={l.creditPartner} disabled={readOnly} onChange={(v) => setLine(i, { creditPartner: v })} placeholder="Gõ mã, tên" />
                            </label>
                          )}
                          {dimsVisible && (
                            <>
                              {dimInput(i, l, 'costItem', 'Khoản mục', costItems, 'voucher-cost-items', need(l, 'trackCostItem', costItems))}
                              {dimInput(i, l, 'department', 'Bộ phận', departments, 'voucher-departments', need(l, 'trackDepartment', departments))}
                              {dimInput(i, l, 'contract', 'Hợp đồng', contracts, 'voucher-contracts', need(l, 'trackContract', contracts))}
                              {dimInput(i, l, 'employee', 'Nhân viên', employees, 'voucher-employees', need(l, 'trackEmployee', employees))}
                              {(cases.length > 0 || l.case) && dimInput(i, l, 'case', 'Vụ việc', cases, 'voucher-cases', need(l, 'trackCase', cases))}
                              {(projects.length > 0 || l.project) && dimInput(i, l, 'project', 'Dự án', projects, 'voucher-projects', need(l, 'trackProject', projects))}
                              {(capitalSources.length > 0 || l.capitalSource) && dimInput(i, l, 'capitalSource', 'Nguồn vốn', capitalSources, 'voucher-capital-sources', need(l, 'trackCapitalSource', capitalSources))}
                              {cash && (
                                <label className="sub-field" title="Chỉ tiêu trên báo cáo lưu chuyển tiền tệ. Để trống: lấy theo lý do hoặc tự xếp theo tài khoản đối ứng.">
                                  <span>Lưu chuyển tiền tệ</span>
                                  <select className="select input" value={l.cashflowCode} disabled={readOnly} onChange={(e) => setLine(i, { cashflowCode: e.target.value })}>
                                    <option value="">Tự xếp</option>
                                    {CASHFLOW_CODES.map(([c, n]) => <option key={c} value={c}>{c} — {n}</option>)}
                                  </select>
                                </label>
                              )}
                            </>
                          )}
                          {showTax && (
                            <>
                              <label className="sub-field">
                                <span>Loại thuế</span>
                                <select className="select input" value={l.taxCode} disabled={readOnly} onChange={(e) => pickTax(i, e.target.value)}>
                                  <option value="">Không có thuế</option>
                                  {taxCodes.filter((t) => t.isActive).map((t) => <option key={t.code} value={t.code}>{t.code} — {t.name}</option>)}
                                </select>
                              </label>
                              <label className="sub-field"><span>Tiền thuế</span><input className="input num" inputMode="numeric" value={l.taxAmount} disabled={readOnly || !l.taxCode} onChange={(e) => setLine(i, { taxAmount: e.target.value })} onBlur={() => setLine(i, { taxAmount: showAmount(l.taxAmount) })} /></label>
                              <label className="sub-field"><span>Ký hiệu HĐ</span><input className="input mono" value={l.invoiceSerial} disabled={readOnly || !l.taxCode} onChange={(e) => setLine(i, { invoiceSerial: e.target.value })} /></label>
                              <label className="sub-field"><span>Số hoá đơn</span><input className="input mono" value={l.invoiceNo} disabled={readOnly || !l.taxCode} onChange={(e) => setLine(i, { invoiceNo: e.target.value })} /></label>
                              <label className="sub-field"><span>Ngày hoá đơn</span><input type="date" className="input" value={l.invoiceDate} disabled={readOnly || !l.taxCode} onChange={(e) => setLine(i, { invoiceDate: e.target.value })} /></label>
                              <label className="sub-field wide"><span>Đơn vị trên hoá đơn</span><input className="input" value={l.invoicePartnerName} disabled={readOnly || !l.taxCode} onChange={(e) => setLine(i, { invoicePartnerName: e.target.value })} placeholder={h.counterparty || 'Tên người bán'} /></label>
                              <label className="sub-field"><span>Mã số thuế</span><input className="input mono" value={l.invoicePartnerTaxCode} disabled={readOnly || !l.taxCode} onChange={(e) => setLine(i, { invoicePartnerTaxCode: e.target.value })} /></label>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={cash ? 1 : 2}>{!readOnly && <Button size="sm" onClick={() => setLines((xs) => [...xs, blankLine()])}><Plus size={14} /> Thêm dòng</Button>}</td>
                <td className="num">{money(subtotal, { blankZero: false })}</td>
                <td colSpan={2} className="muted" style={{ fontWeight: 400 }}>
                  {taxTotal > 0 ? <>Tiền chưa thuế · Thuế <b>{money(taxTotal)}</b> · Tổng thanh toán <b style={{ color: 'var(--ink-900)' }}>{money(total)}</b></> : 'Tổng số tiền'}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
  );
}
