/** Bảng hàng của phiếu mua. */
import { skuInfo, type LineType, type PDoc, type PLine, type ProductUnit } from '@ketoan/contracts/purchasing';
import { Button, Badge } from '@/components/ui';
import { ItemPicker } from '@/components/pickers';
import { TAX_LABEL, type StoredDoc } from '../data';
import { factsText } from '../max-stock/api';
import type { AnalysisRow } from '../max-stock/api';
import type { DocCalc } from '@ketoan/contracts/purchasing';
import { fmt, num } from './purchase-form-common';

/** Bảng hàng của phiếu mua: sửa trực tiếp trên ô. */
export function PurchaseLinesTable({ v, isGiftDoc, showKho, isOrder, calc, selKey, lineLevel, setSelKey, setLine, readOnly, pickSku, unitsOf, changeUnit, setProductSku, need, setPrice, priceHints, set, setPickGoods, setFill, lastOfPartner, copyLines }: {
  v: PDoc;
  isGiftDoc: boolean;
  showKho: boolean;
  isOrder: boolean;
  calc: DocCalc;
  selKey: string;
  lineLevel: (key: string) => "" | "warn" | "bad";
  setSelKey: React.Dispatch<React.SetStateAction<string>>;
  setLine: (key: string, p: Partial<PLine>) => void;
  readOnly: boolean;
  pickSku: (key: string, sku: string, lt?: LineType, wantUnit?: string) => Promise<void>;
  unitsOf: (sku: string) => ProductUnit[];
  changeUnit: (l: PLine, unit: string) => void;
  setProductSku: React.Dispatch<React.SetStateAction<string | null>>;
  need: { parent: string; rows: Map<string, AnalysisRow>; loading: boolean; };
  setPrice: (l: PLine, price: number) => void;
  priceHints: (l: PLine) => JSX.Element | null;
  set: (p: Partial<PDoc>) => void;
  setPickGoods: React.Dispatch<React.SetStateAction<{ text: string; lineType: LineType; } | null>>;
  setFill: React.Dispatch<React.SetStateAction<boolean>>;
  lastOfPartner: StoredDoc | undefined;
  copyLines: (d: StoredDoc) => void;
}) {
  return (
    <div className="purchase-lines-box">
                  <table className="purchase-lines" style={{ minWidth: 1100 }}>
                    <thead><tr>
                      <th>#</th>{v.kind === 'exchange' && <th>Chiều</th>}{!isGiftDoc && <th title="Tự nhận theo mã hàng (quy tắc mã hàng) và đơn giá: giá 0 = hàng tặng">Loại hàng</th>}<th>Mã hàng</th><th>Tên hàng</th><th>ĐVT</th>{showKho && <th title="Theo ô Phân kho ở đầu phiếu — mọi dòng cùng một phân kho">Phân kho</th>}<th className="num">SL</th>{isOrder && <th title="Phân tích thông minh: số liệu tồn chụp lúc thêm hàng / lưu đơn (Phân tích đặt hàng MH02)">Phân tích tồn</th>}
                      <th className="num">{isGiftDoc ? 'Giá trị / ĐVT' : v.priceIncludesVat ? 'Đơn giá gồm thuế' : 'Đơn giá chưa thuế'}</th>
                      {!isGiftDoc && <><th className="num">CK %</th><th>Thuế suất</th><th className="num">Thành tiền chưa thuế</th><th className="num">Tiền thuế</th><th className="num" title="Thành tiền chưa thuế + tiền thuế (sau chiết khấu)">Thành tiền (gồm thuế)</th><th className="num" title="Giá vốn đơn vị thực tế: trước thuế, sau CK, đã chia quà người bán">Giá vốn / ĐVT</th></>}
                      {isGiftDoc && <th>Chương trình</th>}{!isOrder && <><th>Số lô</th><th>NSX</th><th>Hạn dùng</th></>}<th>Ghi chú</th><th />
                    </tr></thead>
                    <tbody>
                      {calc.lines.map((l, i) => (
                        <tr key={l.lineKey} className={`${l.lineKey === selKey ? 'sel' : ''} ${lineLevel(l.lineKey)}`} onClick={() => setSelKey(l.lineKey)}>
                          <td>{i + 1}</td>
                          {v.kind === 'exchange' && <td><select className="select input" value={l.dir ?? 'in'} onChange={(e) => setLine(l.lineKey, { dir: e.target.value as 'in' | 'out' })}><option value="out">Trả đi</option><option value="in">Nhận về</option></select></td>}
                          {!isGiftDoc && <td style={{ width: 150 }}>{(() => {
                            const info = skuInfo(l.sku);
                            const tag = l.sku && info.label && info.kind !== 'normal' ? <span className={`badge badge-${info.tone}`} title={info.hint}>{info.label}</span> : null;
                            if (l.lineType === 'buy') return tag ?? <span className="muted" style={{ fontSize: 12 }}>Hàng mua</span>;
                            return <div>
                              <Badge tone="ok" title="Đơn giá 0 = hàng tặng">Hàng tặng</Badge> {tag}
                              <label className="purchase-share" title="Tích: giá trị hàng tặng chia vào giá vốn hàng mua cùng mã (hàng chia giá). Bỏ tích: quà cho người tiêu dùng, ghi 0 đồng, vào sổ quà"><input type="checkbox" checked={l.lineType === 'gift_seller'} disabled={info.kind === 'promo' || info.kind === 'gift'} onChange={(e) => setLine(l.lineKey, { lineType: e.target.checked ? 'gift_seller' : 'gift_consumer' })} /> chia vào giá vốn</label>
                            </div>;
                          })()}</td>}
                          <td style={{ width: 130 }}>{l.sku || readOnly ? <span className="mono">{l.sku || <Badge tone="warn">Hàng mới</Badge>}</span> : <>{(l.newItem || l.refLineKey) && <Badge tone="warn" style={{ fontSize: 10 }} title="Chưa có mã: chọn mã đã tạo ở Danh mục mặt hàng để gắn">Hàng mới — gắn mã</Badge>}<ItemPicker value={l.sku} onChange={(c) => void pickSku(l.lineKey, c)} hideName style={{ width: 125 }} /></>}{l.newItem && l.sku && <div className="muted" style={{ fontSize: 10.5 }}>đã gắn mã (hàng mới)</div>}</td>
                          <td style={{ minWidth: 240 }} title={l.sku ? 'Tên theo danh mục mặt hàng — không sửa trên phiếu' : 'Hàng mới: ghi tên theo NCC'}>{!l.sku && !readOnly ? <div className="row" style={{ gap: 4 }}><input className="input" style={{ flex: 1 }} value={l.name} placeholder="Tên hàng (theo NCC)" onChange={(e) => setLine(l.lineKey, { name: e.target.value })} /><input className="input mono" style={{ width: 90 }} value={l.supplierSku ?? ''} placeholder="Mã NCC" onChange={(e) => setLine(l.lineKey, { supplierSku: e.target.value || undefined })} /></div> : l.name || <span className="muted">—</span>}{l.supplierSku && l.sku && <div className="muted" style={{ fontSize: 10.5 }}>Mã NCC: {l.supplierSku}</div>}{(l.program || l.autoGift) && <div className="muted" style={{ fontSize: 11 }}>{l.autoGift && <Badge tone="ok" title="Phần mềm tự thêm theo chương trình — số lượng tự chạy theo hàng mua; sửa số lượng thì thôi tự chạy">tự</Badge>} {l.program ? `CT: ${l.program}` : ''}</div>}</td>
                          <td style={{ whiteSpace: 'nowrap' }}>{(() => { const us = unitsOf(l.sku); if (!l.sku && !readOnly) return l.newItem ? <input className="input" style={{ width: 70 }} value={l.unit} placeholder="Lon" onChange={(e) => setLine(l.lineKey, { unit: e.target.value })} /> : <span className="muted" style={{ fontSize: 11.5 }}>chọn mã trước</span>; return us.length && !readOnly ? (
                            <select className="select input" style={{ width: 96 }} value={us.find((u) => u.unit.toLowerCase() === l.unit.toLowerCase())?.unit ?? ''} onChange={(e) => changeUnit(l, e.target.value)} title="ĐVT khai ở Danh mục mặt hàng (×tỉ lệ về ĐVT nhỏ nhất) — đổi ĐVT thì đơn giá quy đổi theo">
                              {!us.some((u) => u.unit.toLowerCase() === l.unit.toLowerCase()) && <option value="">{l.unit || '—'}</option>}
                              {us.map((u) => <option key={u.unit} value={u.unit}>{u.unit}{u.ratio !== 1 ? ` ×${u.ratio}` : ''}</option>)}
                            </select>) : <span title="ĐVT theo danh mục mặt hàng">{l.unit || '—'}</span>; })()}
                            {!readOnly && l.sku && unitsOf(l.sku).length <= 1 && <Button type="button" size="xs" style={{ marginLeft: 3, padding: '0 6px' }} title="Mặt hàng mới có 1 ĐVT — bấm để khai thêm ĐVT (Lốc, Thùng…) và tỉ lệ ngay tại đây" onClick={(e) => { e.stopPropagation(); setProductSku(l.sku); }}>＋</Button>}</td>
                          {showKho && <td style={{ whiteSpace: 'nowrap' }} title="Theo ô Phân kho ở đầu phiếu"><span className="mono">{v.warehouseCode || <span className="muted">mặc định</span>}</span></td>}
                          <td><input className="input num" style={{ width: 70 }} value={fmt(l.qty)} onChange={(e) => setLine(l.lineKey, { qty: num(e.target.value), ...(l.autoGift ? { autoGift: false } : {}) })} /></td>
                          {isOrder && <>
                            <td style={{ fontSize: 10.5, minWidth: 230, lineHeight: 1.3, verticalAlign: 'top' }} title="Phân tích thông minh — số liệu chụp lúc thêm hàng / lưu đơn (ĐVT nhỏ nhất); mở lại đơn vẫn là số lúc đặt">{l.stockInfo ? <>
                              <div className="max-stock-facts2">
                                {([
                                  ['Cần nhập', l.stockInfo.need, 'need'], ['Tồn kho', l.stockInfo.warehouseStock, 'stock'], ['Chưa nhập kho', l.stockInfo.onOrder, ''],
                                  ['BH tháng trước', l.stockInfo.prevMonthSales, ''], ['Bán 1 tuần', l.stockInfo.shopSales, ''], ['Max kho', l.stockInfo.maxWarehouse, 'max'],
                                  ['Đi đường', l.stockInfo.inTransit, ''], ['Max shop', l.stockInfo.maxShop, 'max'], ['Tồn shop', l.stockInfo.shopStock, ''],
                                ] as [string, number | undefined, string][]).filter(([, n]) => n !== undefined).map(([k, n, cls]) => <span key={k} className={`max-stock-f2 ${cls ? `max-stock-f-${cls}` : ''}`}><span>{k}</span><b>{fmt(n) || 0}</b></span>)}
                              </div>
                              {l.family?.length ? <span className="max-stock-fam" title="Họ mã: số ở bảng trên đã cộng dồn mã chính + mã con">{l.family.map((m) => <span key={m.sku} className="max-stock-fam-row"><b className="mono">{m.sku}</b> {m.kind}: {factsText(m)}</span>)}</span> : null}</> : <span className="muted" style={{ whiteSpace: 'normal' }}>{v.status !== 'draft' ? '—' : !need.parent ? '— chi nhánh chưa thuộc cây chi nhánh cha (MH15) nên chưa có phân tích' : need.loading ? 'đang tải phân tích…' : '— mã chưa có trong phân tích (chưa có max, tồn, bán, đi đường, đơn đang đặt)'}</span>}</td>
                          </>}
                          <td><input className="input num" style={{ width: 95 }} value={fmt(l.price)} placeholder={isGiftDoc ? '' : '0 = tặng'} onChange={(e) => (isGiftDoc ? setLine(l.lineKey, { price: num(e.target.value) }) : setPrice(l, num(e.target.value)))} />{!readOnly && !isGiftDoc && priceHints(l)}</td>
                          {!isGiftDoc && <>
                            <td><input className="input num" style={{ width: 52 }} value={l.discountPct ?? ''} disabled={l.lineType !== 'buy'} placeholder="tự" title="Để trống: tự lấy theo chính sách (bậc số lượng…)" onChange={(e) => setLine(l.lineKey, { discountPct: e.target.value === '' ? undefined : num(e.target.value) })} /></td>
                            <td><select className="select input" style={{ width: 92 }} value={l.taxCode} title="Thuế suất GTGT đầu vào — tự lấy theo danh mục mặt hàng" onChange={(e) => setLine(l.lineKey, { taxCode: e.target.value })}>{Object.entries(TAX_LABEL).map(([k, t]) => <option key={k} value={k}>{t}</option>)}{!TAX_LABEL[l.taxCode] && <option value={l.taxCode}>{l.taxCode}</option>}</select></td>
                            <td className="num">{l.lineType === 'buy' ? fmt(l.beforeTax) : <span className="muted">tặng</span>}</td>
                            <td className="num">{fmt(l.tax)}</td>
                            <td className="num"><b>{l.lineType === 'buy' ? fmt(l.beforeTax + l.tax) : ''}</b></td>
                            <td className="num">{l.lineType === 'gift_consumer' ? <span className="muted">—</span> : fmt(l.realUnitCost)}</td>
                          </>}
                          {isGiftDoc && <td><input className="input mono" style={{ width: 110 }} value={l.program ?? ''} placeholder={v.gift?.program ?? ''} onChange={(e) => setLine(l.lineKey, { program: e.target.value.trim() || undefined })} /></td>}
                          {!isOrder && <>
                            <td><input className="input mono" style={{ width: 80 }} value={l.lotNo ?? ''} onChange={(e) => setLine(l.lineKey, { lotNo: e.target.value || undefined })} /></td>
                            <td><input className="input" type="date" style={{ width: 125 }} value={l.mfgDate ?? ''} title="Ngày sản xuất (nếu có)" onChange={(e) => setLine(l.lineKey, { mfgDate: e.target.value || undefined })} /></td>
                            <td><input className="input" type="date" style={{ width: 125 }} value={l.expDate ?? ''} onChange={(e) => setLine(l.lineKey, { expDate: e.target.value || undefined })} /></td>
                          </>}
                          <td><input className="input" style={{ width: 150 }} value={l.note ?? ''} placeholder="Ghi chú dòng" title="Ghi chú của dòng — in trên đơn gửi NCC" onChange={(e) => setLine(l.lineKey, { note: e.target.value || undefined })} /></td>
                          <td>{!readOnly && <Button type="button" size="xs" title="Bỏ dòng" onClick={(e) => { e.stopPropagation(); set({ lines: v.lines.filter((x) => x.lineKey !== l.lineKey) }); }}>×</Button>}</td>
                        </tr>
                      ))}
                      {!v.lines.length && <tr><td colSpan={18} className="lines-empty">
                        {readOnly ? <span className="muted">Phiếu chưa có dòng hàng</span> : <>
                          <div className="muted">Phiếu chưa có hàng</div>
                          <div className="row" style={{ gap: 8, justifyContent: 'center', marginTop: 8 }}>
                            <Button variant="primary" onClick={() => setPickGoods({ text: '', lineType: 'buy' })}>+ Thêm {isGiftDoc ? 'quà' : 'hàng'} từ danh mục</Button>
                            {!isGiftDoc && v.partnerCode && (v.kind === 'order' || v.kind === 'receipt' || v.kind === 'return') && <Button onClick={() => setFill(true)}>Điền mặt hàng của NCC</Button>}
                            {!isGiftDoc && lastOfPartner && <Button onClick={() => copyLines(lastOfPartner)}>Chép từ phiếu {lastOfPartner.docNo}</Button>}
                          </div>
                        </>}
                      </td></tr>}
                    </tbody>
                    {!isGiftDoc && (
                      <tfoot>
                        <tr><td colSpan={(v.kind === 'exchange' ? 7 : 6) + (showKho ? 1 : 0)}>Cộng — mua {fmt(calc.buyQty)} · KM người bán {fmt(calc.giftSellerQty)} · KM NTD / quà {fmt(calc.giftConsumerQty)}</td>
                          <td colSpan={3} className="num">Tiền hàng {fmt(calc.gross)} − CK {fmt(calc.lineDiscount + calc.orderDiscount)}</td>
                          <td className="num">{fmt(calc.beforeTax)}</td><td className="num">{fmt(calc.tax)}</td><td className="num"><b>{fmt(calc.beforeTax + calc.tax)}</b></td><td colSpan={isOrder ? 3 : 6} /></tr>
                      </tfoot>
                    )}
                  </table>
                </div>
  );
}
