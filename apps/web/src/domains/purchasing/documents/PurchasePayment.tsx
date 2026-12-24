/** Thẻ thanh toán của phiếu mua. */
import { paymentDiscountFor, termText, type PDoc, type TraceItem } from '@ketoan/contracts/purchasing';
import { Button, Badge } from '@/components/ui';
import { ListPicker, useAccountList } from '@/components/pickers';
import { vnd } from '../data';
import { dmy } from '../common';
import { TermEditor } from '../policies/policyRules';
import type { DocCalc } from '@ketoan/contracts/purchasing';
import { num } from './purchase-form-common';

/**
 * Tài khoản tiền trả NCC: chọn ngân hàng / quỹ cụ thể (112* chuyển khoản, 111* tiền mặt). Trống = tài khoản mặc định theo cài đặt mua hàng
 * (MH12) / hình thức thanh toán — bút toán ở tab Hạch toán đổi theo ngay.
 */
export function MoneyAccountField({ method, value, onChange }: { method: 'bank' | 'cash'; value: string; onChange: (v: string) => void }) {
  const acc = useAccountList();
  const prefix = method === 'cash' ? '111' : '112';
  const items = (acc.data ?? []).filter((a) => a.isPosting && a.isActive !== false && a.code.startsWith(prefix)).map((a) => ({ code: a.code, name: a.name }));
  return (
    <div className="field">
      <label title="Trống = tài khoản mặc định theo cài đặt">{method === 'cash' ? 'Quỹ tiền mặt' : 'Tài khoản ngân hàng'}</label>
      <ListPicker items={items} value={value} onChange={onChange} placeholder="Mặc định theo cài đặt — gõ để chọn khác" emptyText={`Không có tài khoản ${prefix}* khớp`} />
    </div>
  );
}

/** Thẻ thanh toán, hoá đơn của phiếu mua. */
export function PurchasePayment({ v, due, set, readOnly, termTrace, supplierLink, calc, paymentDiscountPct, payDate, setPayDate }: {
  v: PDoc;
  due: string | undefined;
  set: (p: Partial<PDoc>) => void;
  readOnly: boolean;
  termTrace: TraceItem | undefined;
  supplierLink: string;
  calc: DocCalc;
  paymentDiscountPct: number;
  payDate: string;
  setPayDate: React.Dispatch<React.SetStateAction<string>>;
}) {
  return (
    <div className="purchase-grid2">
                  <div className="purchase-panel purchase-qa">
                    <h4>① Khi nào phải trả tiền cho nhà cung cấp?</h4>
                    {v.term ? <>
                      <div className="purchase-qa-ans">Hạn trả: <b>{due ? dmy(due) : '—'}</b> <Badge tone="info">đặt riêng cho phiếu này</Badge></div>
                      <div style={{ marginTop: 6 }}><TermEditor rule={v.term as unknown as Record<string, unknown>} onChange={(r) => set({ term: r as unknown as PDoc['term'] })} /></div>
                      <div className="muted" style={{ fontSize: 12 }}>{termText(v.term)}</div>
                      {!readOnly && <Button type="button" size="xs" style={{ marginTop: 6 }} onClick={() => set({ term: undefined })}>Bỏ — dùng theo hợp đồng với NCC</Button>}
                    </> : termTrace ? <>
                      <div className="purchase-qa-ans">Hạn trả: <b>{due ? dmy(due) : '—'}</b></div>
                      <div className="muted" style={{ fontSize: 12.5 }}>Theo hợp đồng với NCC: {termTrace.text}</div>
                      {!readOnly && <Button type="button" size="xs" style={{ marginTop: 6 }} onClick={() => set({ term: { basis: 'receipt_date', days: 10, workingDays: true, dayType: 'working' } as PDoc['term'] })}>Phiếu này có hạn khác? Đặt hạn riêng</Button>}
                    </> : <>
                      <div className="purchase-qa-ans purchase-warn">Chưa biết hạn trả</div>
                      <div className="muted" style={{ fontSize: 12.5 }}>Nhà cung cấp này chưa khai điều khoản trả tiền (ví dụ "10 ngày làm việc kể từ ngày nhận hàng"). Khai một lần, các phiếu sau tự tính hạn.</div>
                      <div className="row" style={{ gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                        {supplierLink && <a className="btn btn-xs btn-primary" href={supplierLink} target="_blank" rel="noreferrer">Khai điều khoản cho NCC (mở hồ sơ NCC)</a>}
                        {!readOnly && <Button type="button" size="xs" onClick={() => set({ term: { basis: 'receipt_date', days: 10, workingDays: true, dayType: 'working' } as PDoc['term'] })}>Đặt hạn riêng cho phiếu này</Button>}
                      </div>
                    </>}
                  </div>
                  <div className="purchase-panel purchase-qa">
                    <h4>② Trả đúng hạn có được giảm tiền không?</h4>
                    {calc.paymentDiscountExpected ? <>
                      <div className="purchase-qa-ans purchase-ok">Có — giảm {paymentDiscountPct}% nếu trả trước {due ? dmy(due) : 'hạn'}</div>
                      <div style={{ fontSize: 13 }}>Được giảm <b>{vnd(calc.paymentDiscountExpected)}</b> → chỉ phải trả <b>{vnd(calc.payable - calc.paymentDiscountExpected)}</b>. Phần giảm ghi khi lập phiếu <i>Trả tiền NCC</i>.</div>
                      <div className="row" style={{ gap: 6, alignItems: 'center', marginTop: 6, fontSize: 12.5 }}>Dự kiến trả ngày <input className="input" type="date" style={{ width: 150 }} value={payDate} onChange={(e) => setPayDate(e.target.value)} />
                        {payDate && (() => { const r = paymentDiscountFor(calc.payable, paymentDiscountPct, calc.dueDate, payDate, calc.payable - calc.paymentDiscountExpected); return <span className={r.eligible ? 'purchase-ok' : 'purchase-bad'}>{r.eligible ? `kịp hạn — được giảm ${vnd(r.amount)}` : r.reason}</span>; })()}</div>
                    </> : <>
                      <div className="purchase-qa-ans">Không</div>
                      <div className="muted" style={{ fontSize: 12.5 }}>Nhà cung cấp này không giảm tiền khi trả đúng hạn.</div>
                    </>}
                    {!readOnly && (v.paymentDiscount ? (
                      <div className="row" style={{ gap: 6, alignItems: 'center', marginTop: 6, fontSize: 12.5 }}>Phiếu này giảm <input className="input num" style={{ width: 64 }} value={v.paymentDiscount.pct ?? ''} onChange={(e) => set({ paymentDiscount: e.target.value === '' ? undefined : { pct: num(e.target.value) } })} /> % nếu trả đúng hạn <Button type="button" size="xs" onClick={() => set({ paymentDiscount: undefined })}>Bỏ — theo hợp đồng</Button></div>
                    ) : <Button type="button" size="xs" style={{ marginTop: 6 }} onClick={() => set({ paymentDiscount: { pct: paymentDiscountPct || 1 } })}>Phiếu này có thoả thuận giảm riêng? Ghi %</Button>)}
                  </div>
                </div>
  );
}
