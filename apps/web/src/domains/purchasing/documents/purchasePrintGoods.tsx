/** Mẫu in chứng từ hàng: đơn đặt, bàn giao, nhập kho, trả hàng, đổi hàng, xuất quà. */
import { giftLineValue, termText, type DocCalc, type LineCalc, type PDoc } from '@ketoan/contracts/purchasing';
import { date } from '@/lib/format';
import { Dots, Fields, Foot, OrgHead, Signs, Table, Title, invoiceText, m, mb, opt, qty, sumQty, words, type BillData, type Col, type PrintCtx, type StockData } from '@/components/print';
import './purchasePrint.css';
import { rate, type PurchasePrintDoc, supplierText, warehouseText, dayLower, basisText, lineValue, SETTLE } from './purchasePrintCommon';

const giftLine = (l: LineCalc) => l.lineType !== 'buy';

/** Tên hàng + lô / hạn dùng, đánh dấu hàng khuyến mại. */
const productName = (l: LineCalc) => (
  <>{l.name || l.supplierName || ''}{giftLine(l) ? <i> (hàng KM)</i> : null}{(l.lotNo || l.expDate) && <div className="purchase-sub">{l.lotNo ? `Lô ${l.lotNo}` : ''}{l.expDate ? ` · HSD ${date(l.expDate)}` : ''}</div>}</>
);

/** Bảng hàng có giá: đơn giá như trên phiếu (gồm hay chưa VAT), CK dòng + CK đơn phân bổ, thành tiền trước thuế, thuế. */
function priceCols(d: PDoc, compact?: boolean): Col<LineCalc>[] {
  return [
    { h: 'STT', w: 28, center: true, v: (_, i) => i + 1 },
    { h: 'Mã hàng', w: compact ? 70 : 84, v: (l) => l.sku },
    { h: 'Tên hàng hoá', v: productName },
    { h: 'ĐVT', w: 42, center: true, v: (l) => l.unit },
    { h: 'SL', w: 46, num: true, v: (l) => qty(l.qty) },
    { h: d.priceIncludesVat ? 'Đơn giá (gồm VAT)' : 'Đơn giá', w: 76, num: true, v: (l) => (giftLine(l) ? '' : mb(l.price)) },
    ...(compact ? [] : [{ h: 'Chiết khấu', w: 68, num: true, v: (l: LineCalc) => mb(l.lineDiscount + l.orderDiscount) }]),
    { h: 'Thành tiền trước thuế', w: 88, num: true, v: (l) => (giftLine(l) ? '' : m(l.beforeTax)) },
    { h: 'Thuế', w: 38, center: true, v: (l) => rate(l.taxCode) },
    { h: 'Tiền thuế', w: 72, num: true, v: (l) => mb(l.tax) },
  ];
}

/** Phần cộng tiền của phiếu hàng có giá. */
function TotalRows({ c, label }: { c: DocCalc; label: string }) {
  const total = c.beforeTax + c.tax;
  return (
    <>
      <table className="sheet-fields" style={{ width: '58%', marginLeft: 'auto' }}>
        <tbody>
          <tr><td>Tiền hàng:</td><td className="sheet-right">{m(c.gross)}</td></tr>
          {c.lineDiscount + c.orderDiscount ? <tr><td>Chiết khấu (dòng + trên đơn):</td><td className="sheet-right">− {m(c.lineDiscount + c.orderDiscount)}</td></tr> : null}
          <tr><td>Cộng tiền hàng trước thuế:</td><td className="sheet-right">{m(c.beforeTax)}</td></tr>
          <tr><td>Tiền thuế GTGT:</td><td className="sheet-right">{m(c.tax)}</td></tr>
          <tr><td><b>{label}:</b></td><td className="sheet-right"><b>{m(total)}</b></td></tr>
        </tbody>
      </table>
      <div className="sheet-words">Số tiền viết bằng chữ: <i>{words(total)}</i></div>
    </>
  );
}

/* ------------------------------------------------------------------ đơn đặt hàng */

/** Đơn đặt hàng / đề nghị nhập hàng (rptPhieuPO). */
export function OrderSheet({ p, ctx }: { p: PurchasePrintDoc; ctx: PrintCtx }) {
  const d = p.doc;
  return (
    <>
      <OrgHead ctx={ctx} branchCode={d.branchCode} extra={ctx.org.phone ? <div>ĐT: {ctx.org.phone}</div> : undefined} />
      <Title title="ĐƠN ĐẶT HÀNG" sub="(Đề nghị nhập hàng)" date={d.docDate} no={d.docNo} />
      <Fields rows={[
        ['Nhà cung cấp', <b>{supplierText(p)}</b>],
        ...opt(p.supplier.taxCode, 'Mã số thuế', p.supplier.taxCode),
        ['Địa chỉ', p.supplier.address],
        ['Ngày giao hàng', d.deliveryDate ? date(d.deliveryDate) : ''],
        ['Giao tại (kho nhận)', warehouseText(p, ctx)],
        ...opt(d.term, 'Điều khoản thanh toán', d.term ? termText(d.term) : ''),
        ...opt(d.note, 'Ghi chú', d.note),
      ]} />
      <Table rows={p.calc.lines} minRows={3} cols={priceCols(d)} />
      <TotalRows c={p.calc} label="Tổng cộng tiền đặt hàng" />
      <Signs date={d.docDate} items={[{ title: 'Người lập', name: d.createdByName }, { title: 'Trưởng bộ phận mua hàng' }, { title: 'Kế toán trưởng' }, { title: 'Giám đốc', note: '(Ký, họ tên, đóng dấu)' }]} />
      <Foot ctx={ctx} />
    </>
  );
}

/** Biên bản bàn giao hàng hoá theo đơn đặt (rptBBBGTBPO): SL đặt, SL thực giao, tình trạng ghi tay khi nhận. */
export function HandoverSheet({ p, ctx }: { p: PurchasePrintDoc; ctx: PrintCtx }) {
  const d = p.doc;
  return (
    <>
      <OrgHead ctx={ctx} branchCode={d.branchCode} />
      <Title title="BIÊN BẢN BÀN GIAO HÀNG HOÁ" no={d.docNo} />
      <p className="purchase-p">Hôm nay, {dayLower()}, tại {warehouseText(p, ctx)}, chúng tôi gồm:</p>
      <div className="purchase-sec">BÊN GIAO (Bên A): {p.supplier.name || '..........'}</div>
      <Fields rows={[['Địa chỉ', p.supplier.address], ...opt(p.supplier.taxCode, 'Mã số thuế', p.supplier.taxCode), ['Đại diện', <><Dots /> Chức vụ: ..........................</>]]} />
      <div className="purchase-sec">BÊN NHẬN (Bên B): {ctx.org.name}{ctx.branchName(d.branchCode) && ctx.branchName(d.branchCode) !== ctx.org.name ? ` — ${ctx.branchName(d.branchCode)}` : ''}</div>
      <Fields rows={[['Địa chỉ', ctx.org.address], ...opt(ctx.org.taxCode, 'Mã số thuế', ctx.org.taxCode), ['Đại diện', <><Dots /> Chức vụ: ..........................</>]]} />
      <p className="purchase-p">Hai bên cùng tiến hành giao nhận hàng hoá theo đơn đặt hàng số <b>{d.docNo}</b> ngày {date(d.docDate)}{d.deliveryDate ? `, ngày giao dự kiến ${date(d.deliveryDate)}` : ''} như sau:</p>
      <Table rows={p.calc.lines} minRows={3} cols={[
        { h: 'STT', w: 28, center: true, v: (_, i) => i + 1 },
        { h: 'Mã hàng', w: 84, v: (l) => l.sku },
        { h: 'Tên hàng hoá', v: productName },
        { h: 'ĐVT', w: 42, center: true, v: (l) => l.unit },
        { h: 'SL đặt', w: 54, num: true, v: (l) => qty(l.qty) },
        { h: 'SL thực giao', w: 62, num: true, v: () => '' },
        { h: 'Số lô / HSD', w: 80, v: () => '' },
        { h: 'Tình trạng hàng hoá', w: 110, v: () => '' },
      ]} foot={<tr><td colSpan={4} className="c">Cộng</td><td className="num">{qty(sumQty(p.calc.lines))}</td><td /><td /><td /></tr>} />
      <p className="purchase-p">Bên B đã kiểm tra số lượng, quy cách, hạn sử dụng và tình trạng hàng hoá như bảng trên. Biên bản lập thành 02 bản, mỗi bên giữ 01 bản có giá trị như nhau.</p>
      <Signs items={[{ title: 'ĐẠI DIỆN BÊN GIAO' }, { title: 'ĐẠI DIỆN BÊN NHẬN' }]} />
      <Foot ctx={ctx} />
    </>
  );
}

/** Phiếu nhập kho 01-VT (mẫu chung StockForm): có giá (A4 / A5 ngang) hoặc chỉ số lượng, số lô cho thủ kho. */
export const receiptStockData = (p: PurchasePrintDoc, ctx: PrintCtx, o: { compact?: boolean; noPrice?: boolean } = {}): StockData => {
  const d = p.doc;
  const lot = (l: LineCalc) => [l.lotNo && `Lô ${l.lotNo}`, l.expDate && `HSD ${date(l.expDate)}`].filter(Boolean).join(' · ');
  return {
    dir: 'in', branchCode: d.branchCode, docNo: d.docNo, date: d.docDate, person: supplierText(p), reason: basisText(p), warehouse: warehouseText(p, ctx), note: d.note,
    price: o.noPrice ? 'none' : 'value', compact: o.compact, attach: d.invoice?.no ? `Hoá đơn ${invoiceText(d.invoice)}` : '',
    totalNote: d.kind === 'receipt' && p.calc.tax ? <span className="sheet-note"> — chưa gồm thuế GTGT {m(p.calc.tax)}</span> : undefined,
    lines: p.calc.lines.map((l) => ({ sku: l.sku, name: <>{l.name}{giftLine(l) ? <i> (hàng KM)</i> : null}</>, unit: l.unit, qty: l.qty, amount: lineValue(p, l), lot: lot(l) })),
    signs: [{ title: 'Người lập phiếu', name: d.createdByName }, { title: 'Người giao hàng' }, { title: 'Thủ kho' }, ...(o.noPrice ? [] : [{ title: 'Kế toán trưởng', note: '(Hoặc bộ phận có nhu cầu nhập)' }])],
  };
};

/* ------------------------------------------------------------------ trả / đổi hàng */

/** Phiếu xuất trả hàng nhà cung cấp có giá, thuế (rptMuahoantra). */
export function SupplierReturnSheet({ p, ctx }: { p: PurchasePrintDoc; ctx: PrintCtx }) {
  const d = p.doc;
  return (
    <>
      <OrgHead ctx={ctx} branchCode={d.branchCode} extra={ctx.org.phone ? <div>ĐT: {ctx.org.phone}</div> : undefined} />
      <Title title="PHIẾU XUẤT TRẢ HÀNG NHÀ CUNG CẤP" date={d.docDate} no={d.docNo} />
      <Fields rows={[
        ['Nhà cung cấp', <b>{supplierText(p)}</b>],
        ...opt(p.supplier.taxCode, 'Mã số thuế', p.supplier.taxCode),
        ['Địa chỉ', p.supplier.address],
        ['Xuất tại kho', warehouseText(p, ctx)],
        ['Lý do trả', d.reason ?? ''],
        ...opt(p.related.length, 'Theo phiếu nhập', p.related.join(', ')),
        ...opt(d.invoice?.no, 'Hoá đơn', invoiceText(d.invoice)),
        ...opt(d.note, 'Ghi chú', d.note),
      ]} />
      <Table rows={p.calc.lines} minRows={3} cols={priceCols(d)} />
      <TotalRows c={p.calc} label="Tổng giá trị hàng trả (giảm công nợ)" />
      <Signs date={d.docDate} items={[{ title: 'Người lập phiếu', name: d.createdByName }, { title: 'Người nhận hàng', note: '(Đại diện NCC, ký, họ tên)' }, { title: 'Thủ kho' }, { title: 'Kế toán trưởng' }, { title: 'Giám đốc' }]} />
      <Foot ctx={ctx} />
    </>
  );
}

/** Phiếu xuất trả hàng khổ giấy cuộn 80mm (rptMuahoantra_8cm, mẫu chung BillForm). */
export const supplierReturnBill = (p: PurchasePrintDoc): BillData => {
  const d = p.doc;
  const c = p.calc;
  return {
    branchCode: d.branchCode, title: 'PHIẾU TRẢ HÀNG NCC', docNo: d.docNo, date: d.docDate, info: [`NCC: ${supplierText(p)}`, ...(d.reason ? [`Lý do: ${d.reason}`] : [])],
    lines: c.lines.map((l) => ({ name: `${l.name}${giftLine(l) ? ' (KM)' : ''}`, sub: `${qty(l.qty)} ${l.unit} × ${mb(l.price)}${l.lotNo ? ` · Lô ${l.lotNo}` : ''}`, amount: l.beforeTax + l.tax })),
    totals: [['Trước thuế', c.beforeTax], ['Thuế GTGT', c.tax], ['TỔNG GIÁ TRỊ TRẢ', c.beforeTax + c.tax, true]],
    footer: <><div className="sheet-row" style={{ marginTop: 8 }}><span>Người giao</span><span>Người nhận (NCC)</span></div><div style={{ height: 40 }} /></>,
  };
};

/** Phiếu đổi hàng nhà cung cấp: hàng trả đi / hàng nhận về (theo chiều dòng), chênh lệch và cách xử lý. */
export function ExchangeSheet({ p, ctx }: { p: PurchasePrintDoc; ctx: PrintCtx }) {
  const d = p.doc;
  const out = p.calc.lines.filter((l) => l.dir === 'out');
  const inn = p.calc.lines.filter((l) => (l.dir ?? 'in') === 'in');
  const x = p.calc.exchange;
  const part = (title: string, ls: LineCalc[]) => ls.length ? (
    <>
      <div className="purchase-sec">{title}</div>
      <Table compact rows={ls} cols={priceCols(d, true)} foot={<tr><td colSpan={4} className="c">Cộng</td><td className="num">{qty(sumQty(ls))}</td><td /><td className="num">{m(ls.reduce((s, l) => s + l.beforeTax, 0))}</td><td /><td className="num">{mb(ls.reduce((s, l) => s + l.tax, 0))}</td></tr>} />
    </>
  ) : null;
  return (
    <>
      <OrgHead ctx={ctx} branchCode={d.branchCode} />
      <Title title="PHIẾU ĐỔI HÀNG NHÀ CUNG CẤP" date={d.docDate} no={d.docNo} />
      <Fields rows={[
        ['Nhà cung cấp', <b>{supplierText(p)}</b>],
        ['Địa chỉ', p.supplier.address],
        ['Tại kho', warehouseText(p, ctx)],
        ['Lý do đổi', d.reason ?? ''],
        ...opt(p.related.length, 'Theo phiếu nhập', p.related.join(', ')),
        ...opt(d.note, 'Ghi chú', d.note),
      ]} />
      {part('I. HÀNG TRẢ LẠI NHÀ CUNG CẤP', out)}
      {part(out.length ? 'II. HÀNG NHẬN VỀ' : 'HÀNG ĐỔI', inn)}
      {x && (
        <table className="sheet-fields" style={{ width: '62%', marginLeft: 'auto', marginTop: 6 }}>
          <tbody>
            <tr><td>Giá trị hàng trả đi (gồm thuế):</td><td className="sheet-right">{m(x.outBeforeTax + x.outTax)}</td></tr>
            <tr><td>Giá trị hàng nhận về (gồm thuế):</td><td className="sheet-right">{m(x.inBeforeTax + x.inTax)}</td></tr>
            <tr><td><b>Chênh lệch {x.diff > 0 ? '(công ty trả thêm NCC)' : x.diff < 0 ? '(NCC trả lại công ty)' : ''}:</b></td><td className="sheet-right"><b>{m(Math.abs(x.diff))}</b></td></tr>
            <tr><td>Xử lý chênh lệch:</td><td className="sheet-right">{SETTLE[d.settle ?? 'offset']}</td></tr>
          </tbody>
        </table>
      )}
      {x && x.diff !== 0 && <div className="sheet-words">Chênh lệch viết bằng chữ: <i>{words(Math.abs(x.diff))}</i></div>}
      <Signs date={d.docDate} items={[{ title: 'Người lập phiếu', name: d.createdByName }, { title: 'Đại diện NCC' }, { title: 'Thủ kho' }, { title: 'Kế toán trưởng' }]} />
      <Foot ctx={ctx} />
    </>
  );
}

/** Phiếu xuất kho 02-VT cho xuất quà tặng (mẫu chung StockForm): giá trị quà tạm tính (giá vốn chốt khi tính giá vốn tháng). */
export const giftIssueData = (p: PurchasePrintDoc, ctx: PrintCtx): StockData => {
  const d = p.doc;
  return {
    dir: 'out', branchCode: d.branchCode, docNo: d.docNo, date: d.docDate, person: '', price: 'value', warehouse: warehouseText(p, ctx),
    reason: `Xuất quà tặng${d.gift?.program ? ` — chương trình ${d.gift.program}` : ''}${d.note ? `; ${d.note}` : ''}`,
    totalNote: <span className="sheet-note"> (giá trị tạm tính)</span>,
    lines: p.calc.lines.map((l) => ({ sku: l.sku, name: l.name, unit: l.unit, qty: l.qty, price: l.price, amount: giftLineValue(l), lot: [l.lotNo && `Lô ${l.lotNo}`, l.expDate && `HSD ${date(l.expDate)}`].filter(Boolean).join(' · ') })),
    signs: [{ title: 'Người lập phiếu', name: d.createdByName }, { title: 'Người nhận hàng' }, { title: 'Thủ kho' }, { title: 'Kế toán trưởng', note: '(Hoặc bộ phận có nhu cầu xuất)' }, { title: 'Giám đốc' }],
  };
};
