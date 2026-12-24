/** Cột trợ lý bên phải phiếu mua. */
import { Link } from 'react-router-dom';
import { Fragment } from 'react';
import { amountTax, ratioOf, receiptFromOrder, type PDoc, type ProductUnit, type PromoRow, type SupplierProduct, type Check } from '@ketoan/contracts/purchasing';
import { Button, Badge } from '@/components/ui';
import { TAX_LABEL, today, vnd, type Analysis, type PurchaseData } from '../data';
import { CheckList, UsageBar, dmy } from '../common';
import { PromotionPanel } from '../components/Promotions';
import type { DocCalc, LineCalc, OrderProgress, ReconLine } from '@ketoan/contracts/purchasing';
import { type Tab, fmt } from './purchase-form-common';

/** Cột phải của phiếu mua: kiểm tra, giá mua, chính sách, công nợ và tổng tiền. */
export function PurchaseAssistant({ analyzing, prog, recon, v, onClose, onOpen, data, a, checks, blocking, setSelKey, setTab, isGoods, isGiftDoc, sel, fixedOf, unitsOf, toDocBasis, names, readOnly, applyLastPrice, board, promoAction, togglePromo, setPromoOpen, calc }: {
  analyzing: boolean;
  prog: OrderProgress | null;
  recon: ReconLine[] | null;
  v: PDoc;
  onClose: () => void;
  onOpen: ((d: PDoc) => void) | undefined;
  data: PurchaseData;
  a: Analysis | null;
  checks: Check[];
  blocking: Check[];
  setSelKey: React.Dispatch<React.SetStateAction<string>>;
  setTab: React.Dispatch<React.SetStateAction<Tab>>;
  isGoods: boolean;
  isGiftDoc: boolean;
  sel: LineCalc | undefined;
  fixedOf: (l: { sku: string; unit: string; }) => { row: SupplierProduct; price: number; } | undefined;
  unitsOf: (sku: string) => ProductUnit[];
  toDocBasis: (price: number, inc: boolean, taxCode: string) => number;
  names: { partnerName: (c: string) => string; partner: (c: string) => { name: string; address: string | null | undefined; code: string; companyName?: string; taxCode?: string | null; companyAddress?: string; phone?: string | null; } | undefined; branchName: (c: string) => string; branches: { code: string; name: string; }[]; };
  readOnly: boolean;
  applyLastPrice: (key: string, sku: string) => void;
  board: PromoRow[];
  promoAction: (r: PromoRow) => void;
  togglePromo: (code: string, on: boolean) => void;
  setPromoOpen: React.Dispatch<React.SetStateAction<boolean>>;
  calc: DocCalc;
}) {
  return (
    <aside className="purchase-side">
            <div className="row" style={{ marginBottom: 6, alignItems: 'center' }}><b style={{ fontSize: 14 }}>Trợ lý mua hàng</b><span className="muted" style={{ fontSize: 11, marginLeft: 'auto' }}>{analyzing ? 'đang kiểm tra…' : 'số liệu thật theo sổ'}</span></div>
            {prog && (
              <div className="purchase-panel">
                <h4>Tiến độ giao hàng của đơn {prog.done ? <Badge tone="ok">Đã nhận đủ</Badge> : prog.buyDone ? <Badge tone="warn">Thiếu quà</Badge> : <Badge tone="warn">Còn {prog.remaining}</Badge>}</h4>
                <table className="purchase-mini"><thead><tr><th>Mã</th><th className="num">Đặt</th><th className="num" title="Phiếu nhập đã duyệt">Đã nhận</th><th className="num" title="Phiếu nhập nháp / chờ duyệt">Chờ</th><th>Tình trạng</th></tr></thead><tbody>
                  {(recon ?? []).map((x) => <tr key={x.sku} className={x.state === 'outside_order' || x.state === 'excess' || x.state === 'sku_changed' ? 'purchase-row-warn' : ''} title={x.receipts.map((r) => `${r.docNo || '(nháp)'} ${r.qty} ${r.unit}`).join(' · ')}>
                    <td className="mono">{x.sku}</td><td className="num">{x.ordered || ''}</td><td className="num">{x.received || ''}</td><td className="num">{x.pending || ''}</td>
                    <td style={{ fontSize: 11 }}>{x.state === 'outside_order' ? <span className="purchase-bad">giao ngoài đơn</span> : x.state === 'excess' ? <span className="purchase-bad">thừa {x.diff}</span> : x.state === 'sku_changed' ? <span className="purchase-bad">đổi mã → {x.swappedTo.join(', ')}</span> : x.state === 'short' ? <span className="purchase-warn">thiếu {-x.diff}</span> : 'đủ'}{x.priceDiffPct !== null && Math.abs(x.priceDiffPct) >= 0.01 ? <span className="purchase-warn"> · giá {x.priceDiffPct > 0 ? '+' : ''}{x.priceDiffPct}%</span> : null}</td></tr>)}
                  {/* Hàng tặng trên đơn: đặt / đã nhận (mọi phiếu nhập theo đơn) — thiếu quà thì đơn chưa "đã nhận đủ". */}
                  {prog.gifts.map((g) => <tr key={`qua-${g.sku}`} className={g.remaining > 0 ? 'purchase-row-warn' : ''} title={`${g.name} — hàng tặng (${g.unit})`}>
                    <td className="mono">{g.sku} <Badge tone="ok" style={{ fontSize: 10, padding: '0 4px' }}>tặng</Badge></td><td className="num">{g.ordered || ''}</td><td className="num">{g.received || ''}</td><td className="num"></td>
                    <td style={{ fontSize: 11 }}>{g.remaining > 0 ? <span className="purchase-warn">thiếu quà {g.remaining}</span> : g.received > g.ordered ? <span className="purchase-bad">thừa {Math.round((g.received - g.ordered) * 100) / 100}</span> : 'đủ'}</td></tr>)}
                </tbody></table>
                {prog.receipts.length > 0 && <div className="muted" style={{ fontSize: 11 }}>Phiếu nhập: {prog.receipts.join(', ')} · <Link to={`/purchasing/reconcile?supplier=${encodeURIComponent(v.partnerCode)}`} onClick={onClose}>đối chiếu chi tiết (MH21)</Link></div>}
                {!prog.done && v.status !== 'draft' && v.status !== 'cancelled' && onOpen && <Button variant="primary" size="sm" style={{ marginTop: 6 }} onClick={() => onOpen(receiptFromOrder(v, data.docs, today(), { ...data.units, ...(a?.units ?? {}) }))}>Lập phiếu nhập kho từ đơn (chép phần còn lại)</Button>}
                {!prog.done && v.status === 'draft' && <div className="muted" style={{ fontSize: 11 }}>Duyệt đơn rồi mới lập phiếu nhập từ đơn.</div>}
              </div>
            )}
            <div className="purchase-panel">
              <h4>Kiểm tra {!a ? <Badge>…</Badge> : checks.length ? <span className={`badge ${blocking.length ? 'badge-bad' : checks.some((c) => c.level === 'warn') ? 'badge-warn' : 'badge-info'}`}>{checks.length}</span> : <Badge tone="ok">ổn</Badge>}</h4>
              {a ? <CheckList checks={checks} onPick={(k) => { setSelKey(k); setTab('lines'); }} empty="Phiếu hợp lệ, không có cảnh báo" /> : (
                <ol className="purchase-guide">
                  <li className={v.partnerCode ? 'done' : ''}>Chọn <b>nhà cung cấp</b> — {v.kind === 'payment' ? 'phần mềm gợi ý số nợ còn phải trả (trả hết / phần đến hạn / theo phiếu)' : isGoods ? 'phần mềm tự áp chiết khấu, hạn thanh toán, CKTT theo chính sách của NCC' : 'phiếu gắn vào công nợ của NCC'}</li>
                  <li className={v.branchCode ? 'done' : ''}>Chọn <b>chi nhánh</b> nhận hàng — để kiểm hạn mức công nợ</li>
                  {isGoods && <li>Gõ <b>mã hàng</b>, số lượng, đơn giá — tên, ĐVT, thuế suất tự điền; giá lệch, thiếu lô, vượt hạn mức sẽ hiện ở đây</li>}
                  <li><b>Ghi</b> để lưu nháp, <b>Duyệt</b> để ghi sổ (bút toán, công nợ, kho)</li>
                </ol>
              )}
            </div>
            {isGoods && !isGiftDoc && sel && sel.sku && (
              <div className="purchase-panel">
                <h4>Giá mua · {sel.sku}</h4>
                {(() => {
                  // Mọi giá quy về CÙNG LOẠI GIÁ CỦA PHIẾU (gồm / chưa VAT) và cùng ĐVT của dòng — so trực tiếp được với ô đơn giá.
                  const fixed = fixedOf(sel);
                  const hist = a?.priceHistory[sel.sku] ?? [];
                  const basis = v.priceIncludesVat ? 'gồm VAT' : 'chưa VAT';
                  const us = unitsOf(sel.sku);
                  const histPrice = (h: (typeof hist)[number]) => { const p = toDocBasis(h.unitPrice, h.includesVat, sel.taxCode); return h.unit && us.length && h.unit.toLowerCase() !== sel.unit.toLowerCase() ? Math.round((p / ratioOf(us, h.unit)) * ratioOf(us, sel.unit)) : p; };
                  const fp = fixed ? toDocBasis(fixed.price, fixed.row.priceIncludesVat, sel.taxCode) : 0;
                  return <>
                    <div style={{ fontSize: 12, marginBottom: 4 }}>Mọi giá dưới đây: <b>{basis}</b>, theo {sel.unit || 'ĐVT của dòng'} (đúng loại giá của phiếu).</div>
                    <div className="purchase-kv" style={{ fontSize: 12.5, marginBottom: 4 }}>
                      <span>Đơn giá phiếu này</span><span><b>{fmt(sel.price)}</b></span>
                      {fixed && <><span>Giá đã thoả thuận {fixed.row.partnerCode ? 'với NCC' : '(giá mua chung)'}</span><span><b>{fmt(fp)}</b>{sel.price && fp ? <small className={Math.abs(sel.price - fp) / fp * 100 > (a?.priceWarnPct ?? 2) ? 'purchase-bad' : 'purchase-ok'}> {sel.price === fp ? '✓' : `${sel.price > fp ? '+' : ''}${(((sel.price - fp) / fp) * 100).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%`}</small> : null}</span></>}
                    </div>
                    {fixed && (fixed.row.priceIncludesVat !== v.priceIncludesVat || fixed.row.unit.toLowerCase() !== sel.unit.toLowerCase()) && <div className="muted" style={{ fontSize: 11 }}>Giá khai gốc: {fmt(Number(fixed.row.price))} / {fixed.row.unit} ({fixed.row.priceIncludesVat ? 'gồm' : 'chưa'} VAT) — đã quy đổi.</div>}
                    <table className="purchase-mini"><thead><tr><th>Ngày</th><th>Phiếu</th><th>NCC</th><th className="num">Đơn giá ({basis})</th><th className="num">CK%</th></tr></thead><tbody>
                      {hist.map((h, i) => <tr key={i}><td>{dmy(h.date)}</td><td className="mono">{h.docNo}</td><td>{names.partnerName(h.partnerCode).slice(0, 18)}</td><td className="num">{fmt(histPrice(h))}</td><td className="num">{h.discountPct ?? ''}</td></tr>)}
                      {!hist.length && <tr><td colSpan={5} className="muted">Chưa có lần nhập nào trước ngày này</td></tr>}
                    </tbody></table>
                    <div className="row" style={{ justifyContent: 'space-between', marginTop: 2 }}>
                      <span className="muted" style={{ fontSize: 11 }}>5 lần nhập gần nhất (mọi nguồn), đã quy về {basis}</span>
                      {!readOnly && hist[0] && sel.lineType === 'buy' && <Button size="xs" onClick={() => applyLastPrice(sel.lineKey, sel.sku)}>Dùng giá lần gần nhất</Button>}
                    </div>
                  </>;
                })()}
              </div>
            )}
            {(v.kind === 'receipt' || v.kind === 'order') && <PromotionPanel rows={board} onAction={promoAction} onToggle={readOnly ? undefined : togglePromo} onOpen={() => setPromoOpen(true)} readOnly={readOnly} />}
            {(a?.credit.length ?? 0) > 0 && (
              <div className="purchase-panel">
                <h4>Công nợ & hạn mức</h4>
                {a!.credit.map((s, i) => <UsageBar key={i} s={s} />)}
              </div>
            )}
            <div className="purchase-panel">
              <h4>Tổng tiền</h4>
              <div className="purchase-kv">
                {isGoods && !isGiftDoc ? <>
                  <span>Tiền hàng</span><span>{vnd(calc.gross)}</span>
                  <span>Chiết khấu dòng</span><span>− {vnd(calc.lineDiscount)}</span>
                  <span>Chiết khấu trên đơn</span><span>− {vnd(calc.orderDiscount)}</span>
                  <span>Tiền trước thuế</span><span>{vnd(calc.beforeTax)}</span>
                  {(() => {
                    const by = new Map<string, number>();
                    for (const l of calc.lines) if (l.tax) by.set(l.taxCode, (by.get(l.taxCode) ?? 0) + l.tax);
                    return by.size > 1 ? [...by].map(([k, t]) => <Fragment key={k}><span>Thuế GTGT {TAX_LABEL[k] ?? k}</span><span>{vnd(t)}</span></Fragment>)
                      : <><span>Thuế GTGT{by.size ? ` ${TAX_LABEL[[...by.keys()][0]!] ?? ''}` : ''}</span><span>{vnd(calc.tax)}</span></>;
                  })()}
                  {calc.exchange && <><span>Trả đi / nhận về</span><span>{vnd(calc.exchange.outBeforeTax + calc.exchange.outTax)} / {vnd(calc.exchange.inBeforeTax + calc.exchange.inTax)}</span></>}
                  <span className="total">{v.kind === 'exchange' ? 'Chênh lệch' : v.kind === 'return' ? 'Giảm công nợ' : 'Phải trả NCC'}</span><span className="total">{vnd(calc.payable)}</span>
                  {calc.dueDate && <><span>Hạn thanh toán</span><span>{dmy(calc.dueDate)}</span></>}
                  {calc.paymentDiscountExpected ? <><span>CKTT nếu trả đúng hạn</span><span className="purchase-ok">{vnd(calc.paymentDiscountExpected)}</span></> : null}
                  {(a?.prepayment ?? 0) > 0 && <><span>Đã ứng trước</span><span>− {vnd(a!.prepayment)}</span></>}
                </> : isGiftDoc ? <><span className="total">Giá trị quà</span><span className="total">{vnd(v.lines.reduce((s, l) => s + l.qty * l.price, 0))}</span></>
                  : (v.kind === 'cost' || v.kind === 'rebate') ? <><span>Trước thuế</span><span>{vnd(v.amount)}</span><span>Thuế GTGT</span><span>{vnd(amountTax(v))}</span><span className="total">{v.kind === 'cost' ? 'Phải trả đơn vị dịch vụ' : 'Giảm công nợ NCC'}</span><span className="total">{vnd((v.amount ?? 0) + amountTax(v))}</span></>
                  : <><span className="total">Số tiền</span><span className="total">{vnd((v.amount ?? 0) + (v.paymentDiscountAmount ?? 0))}</span>{v.paymentDiscountAmount ? <><span>trong đó CKTT</span><span>{vnd(v.paymentDiscountAmount)}</span></> : null}</>}
              </div>
            </div>
          </aside>
  );
}
