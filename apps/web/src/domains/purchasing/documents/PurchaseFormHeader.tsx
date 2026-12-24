/** Đầu phiếu mua. */
import { Link } from 'react-router-dom';
import { COST_TYPES, amountTax, brandMix, type PDoc } from '@ketoan/contracts/purchasing';
import { Button, Field } from '@/components/ui';
import { BranchPicker } from '@/components/filters';
import { PartnerPicker } from '@/components/pickers';
import { lastUsed, vnd, type PurchaseData, type StoredDoc } from '../data';
import { dmy } from '../common';
import { SupplierInfo } from '../components/SupplierInfo';
import { invoiceLabel, sameInvoice } from '@ketoan/contracts/purchasing';
import { DocumentPickerField } from '../components/DocumentPicker';
import type { InvoiceRow } from '../invoices/api';
import type { UseQueryResult } from '@tanstack/react-query';
import type { WarehouseInfo } from '../max-stock/api';
import type { DocCalc } from '@ketoan/contracts/purchasing';
import { num, fmt } from './purchase-form-common';
import { MoneyAccountField } from './PurchasePayment';

/** Đầu phiếu mua: số, ngày, chi nhánh, nhà cung cấp, chứng từ gốc. */
export function PurchaseFormHeader({ v, set, readOnly, showKho, activeWhs, isGoods, brands, pickPartner, names, orders, setChon, linesBlank, copyLines, fromInv, supplierInvoices, outside, receipts, data, isGiftDoc, changePriceType, due, debtAll, debtDue, debtRef, refDoc, refReceipt, isOrder, calc }: {
  v: PDoc;
  set: (p: Partial<PDoc>) => void;
  readOnly: boolean;
  showKho: boolean;
  activeWhs: WarehouseInfo[];
  isGoods: boolean;
  brands: { code: string; name: string; }[];
  pickPartner: (c: string) => void;
  names: { partnerName: (c: string) => string; partner: (c: string) => { name: string; address: string | null | undefined; code: string; companyName?: string; taxCode?: string | null; companyAddress?: string; phone?: string | null; } | undefined; branchName: (c: string) => string; branches: { code: string; name: string; }[]; };
  orders: StoredDoc[];
  setChon: React.Dispatch<React.SetStateAction<"order" | "invoices" | "receipt" | null>>;
  linesBlank: boolean;
  copyLines: (d: StoredDoc) => void;
  fromInv: { busy: boolean; note: string; };
  supplierInvoices: InvoiceRow[];
  outside: boolean;
  receipts: StoredDoc[];
  data: PurchaseData;
  isGiftDoc: boolean;
  changePriceType: (inc: boolean) => void;
  due: UseQueryResult<{ rows: { docNo: string; purchaseDocId?: string; dueDate: string; remaining: number; }[]; }, Error>;
  debtAll: number;
  debtDue: number;
  debtRef: number;
  refDoc: StoredDoc | undefined;
  refReceipt: StoredDoc | undefined;
  isOrder: boolean;
  calc: DocCalc;
}) {
  return (
    <div className="purchase-head">
                <Field label="Số phiếu"><input className="input mono" value={v.docNo} placeholder="Tự cấp khi ghi" onChange={(e) => set({ docNo: e.target.value.trim() })} /></Field>
                <Field label="Ngày (*)"><input className="input" type="date" value={v.docDate} onChange={(e) => set({ docDate: e.target.value })} /></Field>
                <Field label="Chi nhánh (*)"><BranchPicker value={v.branchCode} onChange={(c) => { set({ branchCode: c }); if (c) lastUsed.set({ branchCode: c }); }} activeOnly disabled={readOnly} /></Field>
                {showKho && <div className="field"><label title="Mọi dòng hàng của phiếu vào / ra phân kho này (cột Phân kho ở bảng hàng đi theo). Mặc định là kho mặc định của chi nhánh. Hàng cần sang phân kho khác thì lập phiếu chuyển kho.">Phân kho (*)</label>
                  <select className="select input" value={v.warehouseCode ?? ''} disabled={readOnly || !v.branchCode} onChange={(e) => set({ warehouseCode: e.target.value || undefined })}>
                    {!v.branchCode ? <option value="">— chọn chi nhánh trước —</option> : !activeWhs.length ? <option value="">Kho mặc định (chi nhánh chưa khai kho ở DM12)</option> : null}
                    {activeWhs.map((w) => <option key={w.code} value={w.code} title={`${w.name}${w.isDefault ? ' (mặc định)' : ''}${w.isPromo ? ' · kho khuyến mại' : ''}`}>{w.code}{!w.isActive ? ' · ngừng dùng' : ''}</option>)}
                  </select></div>}
                {isGoods && <div className="field"><label title="Nhãn là thuộc tính của mặt hàng (danh mục Ngành → Nhãn → Nhóm): phiếu tự lấy theo các dòng hàng, không chọn tay. Hạn mức / chỉ tiêu / thưởng theo nhãn tính theo phần của từng nhãn">Nhãn hàng (theo mặt hàng)</label>
                  <div className="purchase-brand">{(() => { const mix = brandMix(v); return mix.length ? mix.slice(0, 3).map((m) => <span key={m.brandCode} className="purchase-brand-chip">{brands.find((b) => b.code === m.brandCode)?.name ?? m.brandCode}{mix.length > 1 ? ` ${Math.round(m.share * 100)}%` : ''}</span>) : <span className="muted">tự lấy khi thêm hàng</span>; })()}</div>
                </div>}
                <Field label="Nhà cung cấp (*)" className="span2">
                                                <PartnerPicker value={v.partnerCode} onChange={pickPartner} activeOnly disabled={readOnly} />
                                                {v.partnerCode && <span className="muted" style={{ fontSize: 11, display: 'flex', gap: 6, alignItems: 'center' }}><SupplierInfo code={v.partnerCode} showName={false} />{names.partner(v.partnerCode)?.taxCode ? `MST ${names.partner(v.partnerCode)?.taxCode}` : 'Xem thông tin NCC'}{names.partner(v.partnerCode)?.address ? ` · ${names.partner(v.partnerCode)?.address}` : ''}</span>}
                                              </Field>
                {(v.kind === 'receipt' || v.kind === 'prepayment') && (
                  <Field label="Theo đơn đặt hàng" className="span2">
                                                      <DocumentPickerField disabled={readOnly} count={orders.length} onOpen={() => setChon('order')} onClear={() => set({ refIds: [] })}
                                                        text={(() => { const d = orders.find((x) => x.id === v.refIds?.[0]); return d ? `${d.docNo} · ${dmy(d.docDate)} · ${vnd(d.totals.total)}${d.note ? ` · ${d.note}` : ''}` : undefined; })()}
                                                        placeholder={v.kind === 'receipt' ? '— không theo đơn (nhập ngoài đơn) —' : '— không —'} />
                                                      {/* Chọn đơn chỉ gắn đơn; muốn lấy hàng thì bấm nút này: phần còn lại của đơn + hàng tặng (như lập từ màn đơn). */}
                                                      {v.kind === 'receipt' && !readOnly && (() => { const d = orders.find((x) => x.id === v.refIds?.[0]); return d ? (
                                                        <Button type="button" size="sm" style={{ marginTop: 4 }} title="Chép phần còn lại của đơn (gồm cả hàng tặng) vào phiếu — thay các dòng đang có" onClick={() => { if (linesBlank || window.confirm(`Thay các dòng hàng đang có bằng phần còn lại của đơn ${d.docNo} (gồm cả hàng tặng)?`)) copyLines(d); }}>Chép hàng từ đơn {d.docNo}</Button>
                                                      ) : null; })()}
                                                    </Field>
                )}
                {v.kind === 'receipt' && !readOnly && v.partnerCode && (
                  <div className="field span2"><label title="Hoá đơn NCC đã nhập ở MH22 (Excel / quét / gõ tay): chọn là điền dòng hàng (mã, ĐVT, SL, giá chưa thuế, CK, thuế suất) và số / ngày hoá đơn">Lấy từ hoá đơn NCC <Link to={`/purchasing/supplier-invoices`} className="muted" style={{ fontWeight: 400 }} title="Mở MH22 Hoá đơn đầu vào của NCC">(MH22)</Link></label>
                    <DocumentPickerField disabled={fromInv.busy} count={supplierInvoices.length} onOpen={() => setChon('invoices')}
                      text={(() => { const x = v.invoice?.no ? supplierInvoices.find((i) => sameInvoice(i, { no: v.invoice!.no, series: v.invoice!.serial })) : undefined; return x ? `Đã lấy ${invoiceLabel(x)} · ${dmy(x.date)} · ${vnd(x.total)}` : undefined; })()}
                      placeholder={fromInv.busy ? 'Đang lấy…' : supplierInvoices.length ? 'Chọn hoá đơn để điền dòng hàng, giá, thuế…' : 'NCC chưa có hoá đơn ở MH22'} />
                    {fromInv.note && <span className="purchase-warn" style={{ fontSize: 11 }}>{fromInv.note}</span>}
                  </div>
                )}
                {outside && (
                  <div className="field span4"><label title="Ngoại lệ được phép: phiếu nhập không qua đơn đặt phải ghi lý do; lúc duyệt phần mềm đóng dấu người duyệt, kế toán rà soát riêng (lọc &quot;Nhập ngoài đơn&quot;)">Lý do nhập ngoài đơn (*) <span className="muted" style={{ fontWeight: 400 }}>— đúng quy trình là lập đơn đặt rồi "Lập phiếu nhập" ở đơn</span></label>
                    <input className="input" list="outside-order-reasons" value={v.outsideOrder?.reason ?? ''} placeholder="vd: NCC giao bổ sung hàng thiếu đợt trước" onChange={(e) => set({ outsideOrder: { ...v.outsideOrder, reason: e.target.value } })} />
                    <datalist id="outside-order-reasons">{['NCC giao bổ sung hàng thiếu của đợt trước', 'Mua gấp hàng bán chạy, chưa kịp lập đơn', 'Hàng khuyến mại / hàng mẫu NCC giao trước', 'Nhập lại chứng từ cũ (trước khi dùng phần mềm)', 'NCC giao hàng thay thế / đổi quy cách'].map((x) => <option key={x} value={x} />)}</datalist>
                  </div>
                )}
                {(v.kind === 'return' || v.kind === 'exchange' || v.kind === 'payment') && (
                  <Field label={v.kind === 'payment' ? 'Trả cho phiếu nhập (ưu tiên trừ trước)' : 'Phiếu nhập gốc'} className="span2">
                                                      <DocumentPickerField disabled={readOnly} count={receipts.length} onOpen={() => setChon('receipt')} onClear={() => set({ refIds: [] })}
                                                        text={(() => { const d = receipts.find((x) => x.id === v.refIds?.[0]); return d ? `${d.docNo} · ${dmy(d.docDate)} · ${vnd(d.totals.total)}${d.invoice?.no ? ` · HĐ ${d.invoice.no}` : ''}` : undefined; })()}
                                                        placeholder={`— ${v.kind === 'payment' ? 'trừ theo hạn sớm trước' : 'không'} —`} />
                                                    </Field>
                )}
                {(v.kind === 'cost' || (v.kind === 'rebate' && !v.rebate)) && (
                  <Field label={v.kind === 'cost' ? 'Phân bổ vào phiếu nhập (*) — chọn một hay nhiều phiếu' : 'Phiếu nhập được giảm giá (*) — chọn một hay nhiều phiếu'} className="span4">
                                                      <div className="purchase-pick">
                                                        {(v.kind === 'cost' ? data.docs.filter((d) => d.kind === 'receipt' && d.status === 'approved') : receipts).map((d) => (
                                                          <label key={d.id} className={(v.refIds ?? []).includes(d.id) ? 'on' : ''}>
                                                            <input type="checkbox" checked={(v.refIds ?? []).includes(d.id)} onChange={(e) => set({ refIds: e.target.checked ? [...(v.refIds ?? []), d.id] : (v.refIds ?? []).filter((x) => x !== d.id) })} />
                                                            {d.docNo} · {dmy(d.docDate)} · {vnd(d.totals.beforeTax)}{v.kind === 'cost' ? ` · ${names.partnerName(d.partnerCode)}` : ''}
                                                          </label>
                                                        ))}
                                                        {!(v.kind === 'cost' ? data.docs.some((d) => d.kind === 'receipt' && d.status === 'approved') : receipts.length) && <span className="muted">Chưa có phiếu nhập đã duyệt{v.kind === 'rebate' ? ' của nhà cung cấp này' : ''}</span>}
                                                      </div>
                                                    </Field>
                )}
                {isGoods && !isGiftDoc && <>
                  <div className="field"><label title="Hoá đơn GTGT ghi đơn giá chưa thuế; bảng giá / phiếu giao hàng thường ghi giá đã gồm thuế">Đơn giá nhập vào là</label><select className="select input" value={v.priceIncludesVat ? '1' : '0'} onChange={(e) => changePriceType(e.target.value === '1')}><option value="0">Giá chưa thuế (như trên hoá đơn GTGT)</option><option value="1">Giá đã gồm thuế GTGT</option></select></div>
                  {(v.kind === 'receipt' || v.kind === 'order' || v.kind === 'return') && (
                    <Field label="Chiết khấu trên đơn">
                                                            <div className="row" style={{ gap: 4 }}>
                                                              <select className="select input" style={{ width: 120 }} value={v.orderDiscount === undefined ? 'policy' : v.orderDiscount.pct ? 'pct' : v.orderDiscount.amount ? 'amount' : 'none'}
                                                                onChange={(e) => set({ orderDiscount: e.target.value === 'policy' ? undefined : e.target.value === 'pct' ? { pct: v.orderDiscount?.pct || 5 } : e.target.value === 'amount' ? { amount: v.orderDiscount?.amount || 1_000_000 } : {} })}>
                                                                <option value="policy">Theo chính sách</option><option value="pct">%</option><option value="amount">Bằng tiền</option><option value="none">Không</option>
                                                              </select>
                                                              {v.orderDiscount?.pct !== undefined && <input className="input num" style={{ width: 60 }} value={v.orderDiscount.pct} onChange={(e) => set({ orderDiscount: { pct: num(e.target.value) } })} />}
                                                              {v.orderDiscount?.amount !== undefined && <input className="input num" style={{ width: 110 }} value={fmt(v.orderDiscount.amount)} onChange={(e) => set({ orderDiscount: { amount: num(e.target.value) } })} />}
                                                            </div>
                                                          </Field>
                  )}
                  {v.kind === 'exchange' && <Field label="Xử lý chênh lệch"><select className="select input" value={v.settle ?? 'offset'} onChange={(e) => set({ settle: e.target.value as PDoc['settle'] })}><option value="offset">Bù trừ công nợ</option><option value="pay">Thanh toán bổ sung</option><option value="refund">NCC hoàn tiền</option></select></Field>}
                  {(v.kind === 'return' || v.kind === 'exchange') && <Field label="Lý do"><input className="input" value={v.reason ?? ''} onChange={(e) => set({ reason: e.target.value })} placeholder="Lỗi, cận date, sai quy cách…" /></Field>}
                </>}
                {v.kind === 'receipt' && (
                  <div className="field"><label title="Mốc tính hạn thanh toán theo hợp đồng: ngày nhận đủ hàng và hồ sơ giao hàng hợp lệ">Ngày nhận đủ hàng & hồ sơ</label><input className="input" type="date" value={v.receivedDate ?? v.docDate} onChange={(e) => set({ receivedDate: e.target.value || undefined })} /></div>
                )}
                {(v.kind === 'gift_in' || (v.kind === 'receipt' && v.gift)) && (
                  <Field label="Chương trình quà"><input className="input mono" value={v.gift?.program ?? ''} placeholder="Ví dụ KH-TRI-AN" onChange={(e) => set({ gift: { source: v.gift?.source ?? (v.kind === 'gift_in' ? 'supplier_extra' : 'self_buy'), program: e.target.value.trim() || undefined, hasVat: v.kind === 'receipt' ? Boolean(v.invoice) : false } })} /></Field>
                )}
                {v.kind === 'gift_in' && (
                  <Field label="Nguồn quà"><select className="select input" value={v.gift?.source ?? 'supplier_extra'} onChange={(e) => set({ gift: { source: e.target.value as 'supplier_extra', program: v.gift?.program, hasVat: false } })}><option value="supplier_extra">NCC tặng ngoài hợp đồng</option><option value="supplier_program">NCC tặng theo chương trình</option></select></Field>
                )}
                {(v.kind === 'payment' || v.kind === 'prepayment' || (v.kind === 'exchange' && v.settle && v.settle !== 'offset')) && (
                  <>
                    <Field label="Hình thức"><select className="select input" value={v.method ?? 'bank'} onChange={(e) => set({ method: e.target.value as 'bank' | 'cash', moneyAccount: undefined })}><option value="bank">Chuyển khoản</option><option value="cash">Tiền mặt</option></select></Field>
                    <MoneyAccountField method={v.method ?? 'bank'} value={v.moneyAccount ?? ''} onChange={(x) => set({ moneyAccount: x || undefined })} />
                  </>
                )}
                {!isGoods && <Field label={v.kind === 'cost' ? 'Số tiền chưa thuế (*)' : 'Số tiền (*)'}><input className="input num" value={fmt(v.amount)} disabled={Boolean(v.rebate)} onChange={(e) => set({ amount: num(e.target.value) })} />{(v.kind === 'cost' || v.kind === 'rebate') && amountTax(v) > 0 && <span className="muted" style={{ fontSize: 11 }}>+ VAT {vnd(amountTax(v))} = {vnd((v.amount ?? 0) + amountTax(v))}</span>}</Field>}
                {v.kind === 'cost' && <Field label="Loại chi phí"><select className="select input" value={v.costType ?? 'freight'} onChange={(e) => set({ costType: e.target.value as PDoc['costType'] })}>{Object.entries(COST_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>}
                {v.kind === 'rebate' && <>
                  <Field label="Hoá đơn điều chỉnh giảm"><select className="select input" value={v.taxCode ?? ''} onChange={(e) => set({ taxCode: e.target.value || undefined })}><option value="">Không có (không giảm VAT)</option><option value="V05">Có — VAT 5%</option><option value="V08">Có — VAT 8%</option><option value="V10">Có — VAT 10%</option></select></Field>
                  {v.taxCode && <Field label="Số hoá đơn điều chỉnh"><input className="input mono" value={v.invoice?.no ?? ''} onChange={(e) => set({ invoice: e.target.value ? { no: e.target.value.trim(), date: v.invoice?.date || v.docDate } : undefined })} /></Field>}
                  {!v.rebate && <Field label="Phân bổ theo"><select className="select input" value={v.basis ?? 'value'} onChange={(e) => set({ basis: e.target.value as 'value' | 'qty' })}><option value="value">Giá trị hàng</option><option value="qty">Số lượng</option></select></Field>}
                </>}
                {v.kind === 'cost' && <>
                  <Field label="Thuế GTGT dịch vụ"><select className="select input" value={v.taxCode ?? ''} onChange={(e) => set({ taxCode: e.target.value || undefined })}><option value="">Không thuế</option><option value="V05">5%</option><option value="V08">8%</option><option value="V10">10%</option></select></Field>
                  <Field label="Phân bổ theo"><select className="select input" value={v.basis ?? 'value'} onChange={(e) => set({ basis: e.target.value as 'value' | 'qty' })}><option value="value">Giá trị hàng</option><option value="qty">Số lượng</option></select></Field>
                  <Field label="Số hoá đơn dịch vụ"><input className="input mono" value={v.invoice?.no ?? ''} onChange={(e) => set({ invoice: e.target.value ? { no: e.target.value.trim(), date: v.invoice?.date || v.docDate } : undefined })} /></Field>
                </>}
                {v.kind === 'payment' && v.partnerCode && !readOnly && (
                  <Field label="Gợi ý số tiền (nợ còn phải trả theo sổ)" className="span2">
                                                      <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
                                                        {due.isLoading ? <span className="muted">Đang lấy công nợ…</span> : debtAll ? <>
                                                          <Button type="button" size="xs" onClick={() => set({ amount: debtAll, paymentDiscountAmount: undefined })}>Trả hết {vnd(debtAll)}</Button>
                                                          {debtDue > 0 && debtDue !== debtAll && <Button type="button" size="xs" onClick={() => set({ amount: debtDue, paymentDiscountAmount: undefined })}>Phần đến hạn / quá hạn {vnd(debtDue)}</Button>}
                                                          {debtRef > 0 && <Button type="button" variant="primary" size="xs" onClick={() => set({ amount: debtRef, paymentDiscountAmount: undefined })}>Phiếu {refDoc!.docNo}: {vnd(debtRef)}</Button>}
                                                        </> : <span className="muted">NCC này không còn nợ</span>}
                                                      </div>
                                                    </Field>
                )}
                {v.kind === 'payment' && (
                  <Field label="Chiết khấu thanh toán">
                                                      <div className="row" style={{ gap: 4 }}>
                                                        <input className="input num" style={{ width: 120 }} value={fmt(v.paymentDiscountAmount)} onChange={(e) => set({ paymentDiscountAmount: num(e.target.value) || undefined })} />
                                                        {refReceipt?.paymentDiscount?.pct && <Button type="button" size="xs" title="Tính CKTT của phiếu nhập được chọn" onClick={() => { const c = Math.round((refReceipt.totals.total * refReceipt.paymentDiscount!.pct) / 100); set({ paymentDiscountAmount: c, amount: refReceipt.totals.total - c }); }}>Tính {refReceipt.paymentDiscount.pct}%</Button>}
                                                      </div>
                                                    </Field>
                )}
                {isOrder && <>
                  <Field label="Ngày giao hàng"><input className="input" type="date" value={v.deliveryDate ?? ''} onChange={(e) => set({ deliveryDate: e.target.value || undefined })} /></Field>
                  <div className="field"><label title="NCC giao hàng vào phân kho này — phiếu nhập lập từ đơn tự lấy làm Phân kho. Mặc định là kho mặc định của chi nhánh">Giao tại kho</label>
                    <select className="select input" value={v.deliveryWarehouse ?? ''} disabled={readOnly || !v.branchCode} onChange={(e) => set({ deliveryWarehouse: e.target.value || undefined })}>
                      {!v.branchCode ? <option value="">— chọn chi nhánh trước —</option> : !activeWhs.length ? <option value="">Kho mặc định (chi nhánh chưa khai kho ở DM12)</option> : null}
                      {activeWhs.map((w) => <option key={w.code} value={w.code} title={`${w.name}${w.isDefault ? ' (mặc định)' : ''}${w.isPromo ? ' · kho khuyến mại' : ''}`}>{w.code}</option>)}
                    </select></div>
                  <div className="field"><label title="Ngân sách mua được cấp — chỉ để ước lượng, không chặn">Ngân sách mua</label><input className="input num" value={fmt(v.budget)} placeholder="vd 80.000.000" onChange={(e) => set({ budget: num(e.target.value) || undefined })} />
                    {v.budget ? <span style={{ fontSize: 11.5, fontWeight: 700, color: v.budget - calc.beforeTax >= 0 ? 'var(--ok, #16a34a)' : '#dc2626' }}>{v.budget - calc.beforeTax >= 0 ? 'Còn' : 'Vượt'} {vnd(Math.abs(v.budget - calc.beforeTax))} <span className="muted" style={{ fontWeight: 400 }}>(so tổng sau CK chưa thuế)</span></span> : null}</div>
                </>}
                <Field label="Ghi chú" className="span4"><input className="input" value={v.note ?? ''} onChange={(e) => set({ note: e.target.value })} /></Field>
              </div>
  );
}
