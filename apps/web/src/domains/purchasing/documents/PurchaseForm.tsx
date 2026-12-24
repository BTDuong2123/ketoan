/**
 * PHIẾU MUA HÀNG THÔNG MINH — một form cho mọi chứng từ phía mua (đơn đặt, nhập mua, trả / đổi hàng, nhận / xuất quà, chi phí,
 * ứng trước, trả tiền). Tổng tiền tính ngay khi gõ (bộ máy dùng chung); sau mỗi lần sửa, máy chủ phân tích bằng số liệu thật
 * và bảng "Trợ lý mua hàng" bên phải cập nhật:
 *   1. Kiểm tra: lệch giá, vượt hạn mức, thiếu / thừa quà, trùng / lệch hoá đơn, thiếu lô, cận date (bấm để nhảy tới dòng)
 *   2. Giá mua của dòng đang chọn: giá cố định + 5 lần nhập gần nhất (mọi nguồn nhập)
 *   3. Chính sách tự áp · 4. Công nợ & hạn mức (nợ thật theo sổ) · 5. Tổng tiền, hạn thanh toán, CKTT
 * Duyệt = ghi sổ thật (bút toán, công nợ, kho). Còn cảnh báo chặn thì không duyệt được; vượt hạn mức thì người có quyền
 * "Duyệt ngoại lệ" (ghi lý do vào nhật ký).
 */
import { Link } from 'react-router-dom';
import { orderProgress, type LineType } from '@ketoan/contracts/purchasing';
import { Modal, Button, Badge, Alert, Field, Tabs } from '@/components/ui';
import { HelpDrawer } from '@/components/HelpDrawer';
import { KIND_LABEL, STATUS_LABEL, purchaseApi, vnd, type StoredDoc } from '../data';
import { dmy, statusBadge } from '../common';
import { ProductPicker } from '../components/ProductPicker';
import { GenericExcelImport } from '../components/GenericExcelImport';
import { lineImportSpec, exportLines, type LineColumn, type ImportedLine } from './purchaseLineExcel';
import { PromotionTable, PromotionBar } from '../components/Promotions';
import { Attachments } from '../attachments/Attachments';
import { HistoryPanel } from '../components/HistoryPanel';
import { FillProducts } from './FillProducts';
import { ProductEditor } from '../../../features/catalog/ProductsPage';
import { SupplierOrderPreview, exportSupplierOrder } from './SupplierOrderPreview';
import { PrintButton } from '@/components/print';
import { STATE_LABEL } from '../invoices/api';
import { invoiceLabel, sameInvoice } from '@ketoan/contracts/purchasing';
import { DocumentPicker } from '../components/DocumentPicker';
import { InvoiceModal } from '../invoices/InvoiceModal';
import type { InvoiceRow } from '../invoices/api';
import { loadPrintDoc, printTemplatesOf } from './purchasePrint';
import { type PurchaseFormProps, fmt, newKey, num } from './purchase-form-common';
import { usePurchaseForm } from './usePurchaseForm';
import { PurchaseFormHeader } from './PurchaseFormHeader';
import { PurchaseLinesTable } from './PurchaseLinesTable';
import { PurchasePayment } from './PurchasePayment';
import { PurchaseAssistant } from './PurchaseAssistant';

export { type PurchaseFormProps } from './purchase-form-common';

const LINE_TYPE: Record<LineType, string> = { buy: 'Hàng mua', gift_seller: 'KM người bán (chia giá)', gift_consumer: 'KM người tiêu dùng / quà' };

export function PurchaseForm(props: PurchaseFormProps) {
  const {
    onClose, viewing, frozen, setViewing, v, outside, dirty, readOnly, setHelp, help, supplierPreview, supplierOrderInfo, setSupplierPreview, repricing,
    setRepricing, applyRepricing, excelLines, priceLabel, showKho, defaultWh, setExcelLines, importLines, promoOpen, board,
    promoAction, togglePromo, setPromoOpen, pickGoods, supplierBrands, setPickGoods, isGiftDoc, addProduct, productSku,
    closeProduct, invoicePrompt, setInvoicePrompt, takeInvoice, chon, names, orders, data, set, setChon, supplierInvoices, receipts, debtOf, fill,
    setFill, setTab, tab, headOpen, setHeadOpen, activeWhs, isGoods, brands, pickPartner, linesBlank, copyLines, fromInv,
    changePriceType, due, debtAll, debtDue, debtRef, refDoc, refReceipt, isOrder, calc, tabs, promoOn, promoNote, lastOfPartner,
    setSelKey, selKey, lineLevel, setLine, pickSku, unitsOf, changeUnit, setProductSku, need, setPrice, priceHints, a,
    payDate, setPayDate, checks, stored, analyzing, prog, recon, onOpen, blocking, sel, fixedOf, toDocBasis, applyLastPrice,
    err, problems, creditOnly, busy, save, act,
  } = usePurchaseForm(props);

  return (
    <div className="purchase-sheet" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="purchase-sheet-box" role="dialog" aria-modal="true" onDoubleClick={viewing && !frozen ? (e) => { if (!(e.target as HTMLElement).closest('button, a, .tab, .tabs')) setViewing(false); } : undefined}>
        <div className="purchase-sheet-head">
          <h2>{v.kind === 'rebate' && !v.rebate ? 'Chiết khấu / giảm giá sau mua' : KIND_LABEL[v.kind]} {v.docNo || '(mới)'} <span className={`badge ${statusBadge(v.status)}`}>{STATUS_LABEL[v.status]}</span>{v.override && <Badge tone="warn" style={{ marginLeft: 6 }}>Duyệt ngoại lệ: {v.override.by}</Badge>}{outside && <Badge tone="warn" style={{ marginLeft: 6 }} title={v.outsideOrder?.by ? `Lý do: ${v.outsideOrder.reason}
Duyệt: ${v.outsideOrder.by} · ${new Date(v.outsideOrder.at!).toLocaleString('vi-VN', { hour12: false })}${v.outsideOrder.reviewedBy ? `
Rà soát: ${v.outsideOrder.reviewedBy}${v.outsideOrder.reviewNote ? ` — ${v.outsideOrder.reviewNote}` : ''}` : ''}` : 'Phiếu nhập không theo đơn đặt nào — phải ghi lý do'}>Nhập ngoài đơn{v.outsideOrder?.reviewedBy ? ' · đã rà soát' : v.outsideOrder?.by ? ' · chờ rà soát' : ''}</Badge>}{dirty && !readOnly && <Badge style={{ marginLeft: 6 }}>chưa ghi</Badge>}{viewing && !frozen && <Badge tone="info" style={{ marginLeft: 6 }}>Đang xem — bấm Sửa để thay đổi</Badge>}</h2>
          <Button variant="help" size="sm" onClick={() => setHelp(true)}>? Hướng dẫn</Button>
          <Button variant="ghost" size="sm" onClick={onClose} aria-label="Đóng">✕</Button>
        </div>
        {help && <HelpDrawer guideKey="purchasing-documents" onClose={() => setHelp(false)} />}
        {supplierPreview && <SupplierOrderPreview doc={v} info={supplierOrderInfo()} onClose={() => setSupplierPreview(false)} onExport={() => void exportSupplierOrder(v, supplierOrderInfo())} />}
        {repricing !== null && (
          <Modal title={`Đổi sang "${repricing ? 'giá đã gồm thuế' : 'giá chưa thuế'}"`} onClose={() => setRepricing(null)}
            footer={<><Button variant="primary" onClick={() => applyRepricing(true)}>Quy đổi đơn giá, giữ tổng</Button><Button onClick={() => applyRepricing(false)}>Giữ đơn giá, tính lại tổng</Button><Button onClick={() => setRepricing(null)}>Thôi, không đổi</Button></>}>
            <div className="full" style={{ fontSize: 13, lineHeight: 1.6 }}>
              Phiếu đã có <b>{v.lines.filter((l) => l.sku && l.price > 0).length}</b> dòng có đơn giá. Chọn cách đổi:
              <ul style={{ margin: '6px 0 0 18px' }}>
                <li><b>Quy đổi đơn giá, giữ tổng</b>: đơn giá đã gõ đúng, chỉ chọn nhầm loại giá — phần mềm đổi đơn giá theo thuế suất từng dòng, tổng tiền giữ nguyên (có thể lệch vài đồng do làm tròn).</li>
                <li><b>Giữ đơn giá, tính lại tổng</b>: số đơn giá đang gõ vốn là {repricing ? 'giá gồm thuế' : 'giá chưa thuế'} — tổng tiền tính lại.</li>
                <li><b>Thôi, không đổi</b>: giữ nguyên như cũ.</li>
              </ul>
            </div>
          </Modal>
        )}
        {excelLines && <GenericExcelImport<LineColumn, ImportedLine> s={lineImportSpec(priceLabel, showKho ? v.warehouseCode || defaultWh : '')} onClose={() => setExcelLines(false)} onAdd={(list) => void importLines(list)} />}
        {promoOpen && <PromotionTable rows={board} onAction={promoAction} onToggle={readOnly ? undefined : togglePromo} onClose={() => setPromoOpen(false)} readOnly={readOnly} />}
        {pickGoods && <ProductPicker title={pickGoods.lineType === 'buy' ? 'Thêm hàng vào phiếu — bấm vào dòng để thêm (bấm lại = cộng 1)' : 'Thêm quà ngoài chương trình — bấm vào dòng để thêm'}
          initial={pickGoods.text} repeat prefer={supplierBrands} onClose={() => setPickGoods(null)}
          existing={new Map(v.lines.filter((l) => l.sku && l.lineType === (isGiftDoc ? 'gift_consumer' : pickGoods.lineType)).map((l) => [l.sku, `đang ${fmt(l.qty)} ${l.unit}`]))}
          onPick={(p) => addProduct(p, pickGoods.lineType)} />}
        {productSku && <ProductEditor sku={productSku} startTab="units" startEditing onClose={() => void closeProduct()} />}
        {invoicePrompt && <InvoiceModal id={invoicePrompt.id} partnerCode={v.partnerCode} lockPartner onClose={() => setInvoicePrompt(null)}
          onSaved={() => { const id = invoicePrompt.id; setInvoicePrompt(null); void takeInvoice(id, 'fixed'); }}
          note={<>Hoá đơn còn <b>{invoicePrompt.count} dòng chưa biết là mã nào bên mình</b> — chọn mã (bấm gợi ý hoặc tìm) và ĐVT tương ứng rồi bấm <b>Ghi</b>. Phần mềm nhớ cách NCC ghi các dòng này (lần sau tự nhận) và điền đủ dòng vào phiếu nhập. Đóng hộp này thì phiếu chưa lấy hoá đơn.</>} />}
        {chon === 'order' && <DocumentPicker<StoredDoc> title={`Chọn đơn đặt hàng của ${names.partnerName(v.partnerCode) || v.partnerCode}`} storageKey="purchasing-pick-order" rows={orders} rowKey={(d) => d.id}
          dateOf={(d) => d.docDate} searchOf={(d) => [d.docNo, d.note, d.branchCode, ...d.lines.flatMap((l) => [l.sku, l.name])].join(' ')}
          chips={v.kind === 'receipt' ? [{ key: 'pending', label: 'Chỉ đơn còn chờ giao', on: true, test: (d) => !orderProgress(d, data.docs, v.id, data.units).done }] : []}
          noneLabel={v.kind === 'receipt' ? 'Không theo đơn (nhập ngoài đơn)' : 'Không chọn'} onNone={() => set({ refIds: [] })}
          onPick={(d) => set({ refIds: [d.id] })} onClose={() => setChon(null)}
          note="Đơn đặt đã duyệt của NCC này. Tiến độ = SL đã nhận (phiếu nhập đã duyệt, quy ĐVT nhỏ nhất) / SL đặt."
          columns={[
            { key: 'docNo', header: 'Số đơn', type: 'code', width: 120 },
            { key: 'docDate', header: 'Ngày', width: 90, value: (d) => dmy(d.docDate) },
            { key: 'branchCode', header: 'Chi nhánh', width: 90 },
            { key: 'lines', header: 'Số dòng', type: 'number', width: 70, value: (d) => d.lines.filter((l) => l.lineType === 'buy').length },
            { key: 'total', header: 'Tổng tiền', type: 'money', width: 120, value: (d) => d.totals.total },
            { key: 'prog', header: 'Đã nhận / đặt', width: 120, value: (d) => { const p = orderProgress(d, data.docs, v.id, data.units); return `${p.received.toLocaleString('vi-VN')} / ${p.ordered.toLocaleString('vi-VN')}`; } },
            { key: 'state', header: 'Tình trạng', width: 130, value: (d) => (orderProgress(d, data.docs, v.id, data.units).done ? 'Đã giao đủ' : 'Còn chờ giao'),
              render: (d) => (orderProgress(d, data.docs, v.id, data.units).done ? <Badge tone="ok">Đã giao đủ</Badge> : <Badge tone="info">Còn chờ giao</Badge>) },
            { key: 'items', header: 'Mặt hàng', width: 280, value: (d) => d.lines.filter((l) => l.lineType === 'buy').map((l) => `${l.sku} ${l.name}`).join('; ') },
            { key: 'note', header: 'Ghi chú', width: 200, value: (d) => d.note ?? '' },
          ]} />}
        {chon === 'invoices' && <DocumentPicker<InvoiceRow> title={`Chọn hoá đơn NCC (MH22) của ${names.partnerName(v.partnerCode) || v.partnerCode}`} storageKey="purchasing-pick-invoice" rows={supplierInvoices} rowKey={(x) => x.id!}
          dateOf={(x) => x.date} searchOf={(x) => [x.series, x.no, invoiceLabel(x), x.sellerTaxCode, x.note, ...x.receipts.map((r) => r.docNo)].join(' ')}
          chips={[{ key: 'open', label: 'Chỉ hoá đơn chưa có phiếu nhập', on: true, test: (x) => !x.receipts.length }]}
          onPick={(x) => void takeInvoice(x.id!)} onClose={() => setChon(null)}
          note="Chọn là điền dòng hàng (mã, ĐVT, SL, giá chưa thuế, CK, thuế suất) và số / ngày hoá đơn vào phiếu. Dòng hoá đơn chưa nhận diện mã thì chưa đưa vào — chọn mã ở MH22."
          columns={[
            { key: 'label', header: 'Ký hiệu - Số HĐ', type: 'code', width: 140, value: (x) => invoiceLabel(x) },
            { key: 'date', header: 'Ngày HĐ', width: 90, value: (x) => dmy(x.date) },
            { key: 'sellerTaxCode', header: 'MST người bán', type: 'code', width: 110 },
            { key: 'totalBeforeTax', header: 'Tiền hàng', type: 'money', width: 120 },
            { key: 'totalTax', header: 'Tiền thuế', type: 'money', width: 100 },
            { key: 'total', header: 'Tổng thanh toán', type: 'money', width: 130 },
            { key: 'lineCount', header: 'Số dòng', type: 'number', width: 70 },
            { key: 'unmatched', header: 'Chưa nhận diện', type: 'number', width: 90 },
            { key: 'state', header: 'Tình trạng', width: 150, value: (x) => STATE_LABEL[x.state][0], render: (x) => <span className={`badge ${STATE_LABEL[x.state][1]}`} title={x.issues.join('\n') || STATE_LABEL[x.state][2]}>{STATE_LABEL[x.state][0]}</span> },
            { key: 'receipts', header: 'Phiếu nhập đã gắn', width: 160, value: (x) => x.receipts.map((r) => r.docNo || '(nháp)').join(', ') },
          ]} />}
        {chon === 'receipt' && <DocumentPicker<StoredDoc> title={`Chọn phiếu nhập của ${names.partnerName(v.partnerCode) || v.partnerCode}`} storageKey="purchasing-pick-receipt" rows={receipts} rowKey={(d) => d.id}
          dateOf={(d) => d.docDate} searchOf={(d) => [d.docNo, d.note, d.invoice?.no, d.branchCode, ...d.lines.flatMap((l) => [l.sku, l.name, l.lotNo ?? ''])].join(' ')}
          noneLabel={v.kind === 'payment' ? 'Trừ theo hạn sớm trước' : 'Không chọn'} onNone={() => set({ refIds: [] })}
          onPick={(d) => set({ refIds: [d.id] })} onClose={() => setChon(null)}
          columns={[
            { key: 'docNo', header: 'Số phiếu', type: 'code', width: 120 },
            { key: 'docDate', header: 'Ngày', width: 90, value: (d) => dmy(d.docDate) },
            { key: 'branchCode', header: 'Chi nhánh', width: 90 },
            { key: 'invoice', header: 'Số HĐ', type: 'code', width: 110, value: (d) => (d.invoice ? `${d.invoice.serial ? `${d.invoice.serial}-` : ''}${d.invoice.no}` : '') },
            { key: 'total', header: 'Tổng tiền', type: 'money', width: 120, value: (d) => d.totals.total },
            // Trả tiền: thấy ngay phiếu còn nợ bao nhiêu trước khi chọn (theo sổ công nợ; trả nhiều lần thì đã trừ các lần trước).
            ...(v.kind === 'payment' ? [
              { key: 'paid', header: 'Đã trả', type: 'money' as const, width: 120, value: (d: StoredDoc) => (d.status === 'approved' ? d.totals.total - debtOf(d) : 0) },
              { key: 'debt', header: 'Còn nợ', type: 'money' as const, width: 120, value: (d: StoredDoc) => (d.status === 'approved' ? debtOf(d) : 0),
                render: (d: StoredDoc) => (d.status !== 'approved' ? <span className="muted">chưa ghi sổ</span> : debtOf(d) > 0 ? <b>{vnd(debtOf(d))}</b> : <Badge tone="ok">Đã trả hết</Badge>) },
            ] : []),
            { key: 'dueDate', header: 'Hạn trả', width: 90, value: (d) => dmy(d.dueDate) },
            { key: 'items', header: 'Mặt hàng', width: 280, value: (d) => d.lines.filter((l) => l.sku).map((l) => `${l.sku} ${l.name}${l.lotNo ? ` (lô ${l.lotNo})` : ''}`).join('; ') },
            { key: 'note', header: 'Ghi chú', width: 200, value: (d) => d.note ?? '' },
          ]} />}
        {fill && <FillProducts doc={v} data={data} onClose={() => setFill(false)} onAdd={(ls) => { setFill(false); set({ lines: [...v.lines.filter((l) => l.sku), ...ls] }); setTab('lines'); }} />}
        <div className={`purchase-sheet-body ${readOnly ? 'view-plain' : ''}`}>
          {/* Thẻ Hàng hoá: khung trái không cuộn cả khối — bảng hàng chiếm phần còn lại và tự cuộn (thanh cuộn ngang luôn thấy, đầu phiếu đứng yên). */}
          <div className={`purchase-main ${tab === 'lines' ? 'purchase-main-lines' : ''}`}>
            {!headOpen && (
              <div className="purchase-head-mini" onClick={() => setHeadOpen(true)} title="Bấm để mở đầu phiếu">
                <span className="mono">{v.docNo || 'phiếu mới'}</span><span>{v.docDate.split('-').reverse().join('/')}</span>
                <span><b>{v.branchCode}</b> {names.branchName(v.branchCode)}</span><span><b>{v.partnerCode}</b> {names.partnerName(v.partnerCode)}</span>
                {v.note && <span className="muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0, flex: 1 }}>{v.note}</span>}
              </div>
            )}
            <fieldset disabled={readOnly} style={{ border: 0, padding: 0, margin: 0, display: headOpen ? undefined : 'none' }}>
              <PurchaseFormHeader v={v} set={set} readOnly={readOnly} showKho={showKho} activeWhs={activeWhs} isGoods={isGoods} brands={brands} pickPartner={pickPartner} names={names} orders={orders} setChon={setChon} linesBlank={linesBlank} copyLines={copyLines} fromInv={fromInv} supplierInvoices={supplierInvoices} outside={outside} receipts={receipts} data={data} isGiftDoc={isGiftDoc} changePriceType={changePriceType} due={due} debtAll={debtAll} debtDue={debtDue} debtRef={debtRef} refDoc={refDoc} refReceipt={refReceipt} isOrder={isOrder} calc={calc} />
            </fieldset>

            <Tabs style={{ padding: 0, marginBottom: 8 }}>{tabs.map(([k, l]) => <button key={k} className={`tab ${tab === k ? 'active' : ''}`} onClick={() => setTab(k)}>{l}</button>)}<Button type="button" size="xs" data-view-ok style={{ marginLeft: 'auto', alignSelf: 'center' }} onClick={() => setHeadOpen(!headOpen)} title={headOpen ? 'Thu gọn đầu phiếu thành một dòng — bảng hàng rộng chỗ hơn' : 'Mở lại đầu phiếu'}>{headOpen ? 'Thu gọn đầu phiếu ▴' : 'Mở đầu phiếu ▾'}</Button></Tabs>

            {tab === 'lines' && (<>
              {(v.kind === 'receipt' || v.kind === 'order') && <PromotionBar rows={board} note={promoOn ? promoNote : []} onOpen={() => setPromoOpen(true)} />}
              {isOrder && v.lines.length > 0 && <div className="row" data-view-ok style={{ gap: 6, marginBottom: 6, alignItems: 'center' }}>
                <Button type="button" size="sm" disabled={!v.partnerCode} onClick={() => setSupplierPreview(true)} title="Xem đơn theo mẫu Excel gửi NCC (màu, cột như mẫu quen dùng)">Xem mẫu đơn gửi NCC</Button>
                <Button type="button" size="sm" disabled={!v.partnerCode} onClick={() => void exportSupplierOrder(v, supplierOrderInfo())} title="Tải tệp Excel đúng mẫu để gửi NCC">Xuất Excel mẫu NCC</Button>
                {v.lines.some((l) => !l.sku) && <Badge tone="warn">{v.lines.filter((l) => !l.sku).length} dòng hàng mới chưa có mã — gắn mã khi hàng về</Badge>}
              </div>}
              <fieldset disabled={readOnly} className="purchase-lines-wrap" style={{ border: 0, padding: 0, margin: 0 }}>
                {!readOnly && (
                  <div className="lines-bar">
                    <Button variant="primary" size="sm" onClick={() => setPickGoods({ text: '', lineType: 'buy' })} title="Mở danh mục mặt hàng: gõ tên không dấu / mã hoặc quét mã, bấm vào dòng là thêm (phím tắt F3)">+ Thêm {isGiftDoc ? 'quà' : 'hàng'} <kbd>F3</kbd></Button>
                    {!isGiftDoc && v.partnerCode && (v.kind === 'order' || v.kind === 'receipt' || v.kind === 'return') && <Button size="sm" onClick={() => setFill(true)} title="Danh sách mặt hàng NCC này bán: tích chọn, điền số lượng (gợi ý min–max / lần trước), giá tự lấy">Điền mặt hàng của NCC</Button>}
                    {!isGiftDoc && lastOfPartner && linesBlank && <Button size="sm" onClick={() => copyLines(lastOfPartner)} title="Chép mã hàng, số lượng, đơn giá, thuế suất — sửa lại cho đúng lần này">Chép từ phiếu {lastOfPartner.docNo} ({dmy(lastOfPartner.docDate)})</Button>}
                    {!isGiftDoc && <Button size="sm" onClick={() => setPickGoods({ text: '', lineType: 'gift_consumer' })} title="Quà NCC tặng thêm ngoài chương trình. Quà theo chương trình phần mềm tự thêm">+ Quà ngoài chương trình</Button>}
                    {isOrder && <Button size="sm" onClick={() => { const k = newKey(); set({ lines: [...v.lines, { lineKey: k, sku: '', name: '', unit: '', qty: 0, price: 0, taxCode: 'V08', lineType: 'buy', newItem: true }] }); setSelKey(k); }} title="Hàng NCC mới chào, chưa có mã trong danh mục: ghi tên, mã bên NCC, ĐVT, quy cách. Hàng về thì gắn mã ở phiếu nhập">+ Hàng mới chưa có mã</Button>}
                    <span className="lines-bar-sep" />
                    <Button size="sm" onClick={() => setExcelLines(true)} title="Nhập dòng hàng từ tệp Excel: có hướng dẫn cột, file mẫu, xem trước (mã / ĐVT sai báo đỏ)">Nhập Excel</Button>
                    <Button size="sm" disabled={!v.lines.some((l) => l.sku)} onClick={() => void exportLines(`${v.docNo || KIND_LABEL[v.kind]}-hang-hoa.xlsx`, calc.lines, priceLabel, showKho ? v.warehouseCode || defaultWh : '')} title="Xuất dòng hàng ra Excel — đúng bộ cột của mẫu nhập, sửa xong nhập lại được">Xuất Excel</Button>
                    <span className="lines-bar-hint" title="Tên, ĐVT, thuế suất, nhãn theo danh mục; giá theo giá mua của NCC; chiết khấu và quà theo chương trình tự áp">tên · ĐVT · thuế · giá · khuyến mại tự điền</span>
                  </div>
                )}
                {/* Bảng hàng tự cuộn trong khung (cao theo màn hình): tiêu đề cột đứng yên, thanh cuộn ngang luôn thấy, phần đầu phiếu không bị cuộn mất. */}
                <PurchaseLinesTable v={v} isGiftDoc={isGiftDoc} showKho={showKho} isOrder={isOrder} calc={calc} selKey={selKey} lineLevel={lineLevel} setSelKey={setSelKey} setLine={setLine} readOnly={readOnly} pickSku={pickSku} unitsOf={unitsOf} changeUnit={changeUnit} setProductSku={setProductSku} need={need} setPrice={setPrice} priceHints={priceHints} set={set} setPickGoods={setPickGoods} setFill={setFill} lastOfPartner={lastOfPartner} copyLines={copyLines} />
              </fieldset>
            </>)}

            {tab === 'payment' && (() => {
              // Ba câu hỏi người dùng hay hỏi — trả lời thẳng bằng câu, chi tiết kỹ thuật để trong nút "đặt riêng".
              const due = a?.calc.dueDate ?? calc.dueDate;
              const termTrace = calc.trace.find((t) => t.kind === 'payment_term');
              const paymentDiscountPct = calc.paymentDiscountExpected && calc.payable ? Math.round((calc.paymentDiscountExpected / calc.payable) * 10000) / 100 : 0;
              const supplierLink = v.partnerCode ? `/purchasing/suppliers/${encodeURIComponent(v.partnerCode)}?tab=contracts` : '';
              const sum = (v.schedule ?? []).reduce((x, y) => x + y.amount, 0);
              return (
              <fieldset disabled={readOnly} style={{ border: 0, padding: 0, margin: 0 }}>
                <PurchasePayment v={v} due={due} set={set} readOnly={readOnly} termTrace={termTrace} supplierLink={supplierLink} calc={calc} paymentDiscountPct={paymentDiscountPct} payDate={payDate} setPayDate={setPayDate} />
                <div className="purchase-panel purchase-qa">
                  <h4>③ Trả một lần hay nhiều lần? {!readOnly && !(v.schedule ?? []).length && <Button size="xs" style={{ marginLeft: 'auto' }} onClick={() => { const n = 3; const each = Math.floor(calc.payable / n); set({ schedule: Array.from({ length: n }, (_, k) => ({ seq: k + 1, dueDate: due ?? v.docDate, amount: k === n - 1 ? calc.payable - each * (n - 1) : each })) }); }}>Chia 3 đợt</Button>}</h4>
                  {(v.schedule ?? []).length ? (
                    <table className="purchase-mini"><thead><tr><th>Đợt</th><th>Hạn trả đợt</th><th className="num">Số tiền</th><th /></tr></thead><tbody>
                      {(v.schedule ?? []).map((x, k) => (
                        <tr key={k}><td>{x.seq}</td>
                          <td><input className="input" type="date" value={x.dueDate} onChange={(e) => set({ schedule: v.schedule!.map((y, m) => (m === k ? { ...y, dueDate: e.target.value } : y)) })} /></td>
                          <td className="num"><input className="input num" value={fmt(x.amount)} onChange={(e) => set({ schedule: v.schedule!.map((y, m) => (m === k ? { ...y, amount: num(e.target.value) } : y)) })} /></td>
                          <td><Button size="xs" title="Bỏ đợt" onClick={() => set({ schedule: v.schedule!.filter((_, m) => m !== k) })}>×</Button></td></tr>
                      ))}
                      <tr><td colSpan={2}>Cộng</td><td className={`num ${sum === calc.payable ? 'purchase-ok' : 'purchase-bad'}`}>{vnd(sum)} / {vnd(calc.payable)}</td><td>{!readOnly && <Button size="xs" onClick={() => set({ schedule: undefined })}>Trả một lần</Button>}</td></tr>
                    </tbody></table>
                  ) : <div className="muted" style={{ fontSize: 12.5 }}>Trả một lần{due ? ` trước ${dmy(due)}` : ''}. NCC cho trả nhiều lần thì bấm "Chia 3 đợt" rồi sửa ngày, số tiền từng đợt — tiền trả sau này tự trừ vào đợt sớm trước.</div>}
                </div>
                {(a?.prepayment ?? 0) > 0 && <Alert tone="ok">Đã ứng trước {vnd(a!.prepayment)} theo đơn {a!.refOrder?.docNo} — khi duyệt tự trừ, còn phải trả {vnd(Math.max(0, calc.payable - a!.prepayment))}.</Alert>}
              </fieldset>
              );
            })()}

            {tab === 'invoices' && (
              <fieldset disabled={readOnly} style={{ border: 0, padding: 0, margin: 0 }}>
                <div className="purchase-head">
                  <Field label="Số hoá đơn"><input className="input mono" value={v.invoice?.no ?? ''} onChange={(e) => set({ invoice: e.target.value ? { no: e.target.value.trim(), serial: v.invoice?.serial, date: v.invoice?.date || v.docDate, total: v.invoice?.total } : undefined })} /></Field>
                  <Field label="Ký hiệu"><input className="input mono" value={v.invoice?.serial ?? ''} disabled={!v.invoice} onChange={(e) => v.invoice && set({ invoice: { ...v.invoice, serial: e.target.value } })} /></Field>
                  <Field label="Ngày hoá đơn"><input className="input" type="date" value={v.invoice?.date ?? ''} disabled={!v.invoice} onChange={(e) => v.invoice && set({ invoice: { ...v.invoice, date: e.target.value } })} /></Field>
                  <Field label="Tổng tiền trên hoá đơn"><input className="input num" value={fmt(v.invoice?.total)} disabled={!v.invoice} onChange={(e) => v.invoice && set({ invoice: { ...v.invoice, total: num(e.target.value) || undefined } })} /></Field>
                  <div className="field"><label title="Hoá đơn sai phải điều chỉnh: hạn thanh toán lùi đúng số ngày NCC sửa hoá đơn">HĐ sai — ngày báo NCC</label><input className="input" type="date" value={v.invoiceFix?.from ?? ''} onChange={(e) => set({ invoiceFix: e.target.value ? { from: e.target.value, to: v.invoiceFix?.to ?? e.target.value } : undefined })} /></div>
                  <Field label="Ngày nhận HĐ điều chỉnh"><input className="input" type="date" value={v.invoiceFix?.to ?? ''} disabled={!v.invoiceFix} onChange={(e) => v.invoiceFix && set({ invoiceFix: { ...v.invoiceFix, to: e.target.value || v.invoiceFix.from } })} /></Field>
                </div>
                <div className="purchase-panel">
                  <h4>Đối soát tự động</h4>
                  <table className="purchase-mini"><tbody>
                    <tr><td>Tổng tính từ dòng hàng (sau CK, gồm thuế)</td><td className="num">{vnd(calc.payable)}</td><td /></tr>
                    <tr><td>Tổng trên hoá đơn</td><td className="num">{v.invoice?.total ? vnd(v.invoice.total) : '—'}</td>
                      <td>{v.invoice?.total ? (Math.abs(v.invoice.total - calc.payable) < 1 ? <span className="purchase-ok">✓ khớp</span> : <span className="purchase-bad">lệch {vnd(v.invoice.total - calc.payable)}</span>) : <span className="muted">chưa nhập</span>}</td></tr>
                    <tr><td>Trùng số hoá đơn cùng NCC</td><td /><td>{checks.some((c) => c.code === 'invoice_dup') ? <span className="purchase-bad">⛔ {checks.find((c) => c.code === 'invoice_dup')!.text}</span> : <span className="purchase-ok">✓ không trùng</span>}</td></tr>
                    <tr><td>Tiền ứng trước chưa đối trừ</td><td className="num">{vnd(a?.prepayment)}</td><td>{a?.prepayment ? <span className="purchase-ok">tự đối trừ khi duyệt</span> : <span className="muted">—</span>}</td></tr>
                  </tbody></table>
                </div>
                {v.kind === 'receipt' && (() => {
                  const c = checks.find((x) => x.code === 'inv_match' || x.code === 'inv_diff' || x.code === 'inv_not_stored');
                  return (
                    <div className="purchase-panel">
                      <h4>Đối soát với hoá đơn NCC đã lưu (MH22) — từng dòng: số lượng, giá chưa thuế, thuế suất, tổng tiền</h4>
                      {!v.invoice?.no ? <div className="muted">Chưa ghi số hoá đơn. Chọn ở ô "Lấy từ hoá đơn NCC" (đầu phiếu) hoặc gõ số hoá đơn ở trên — phần mềm tự đối soát nếu hoá đơn đã có ở MH22.</div>
                        : !a ? <div className="muted">{supplierInvoices.some((x) => sameInvoice(x, { no: v.invoice!.no, series: v.invoice!.serial })) ? `Hoá đơn ${v.invoice.no} có ở MH22 — ` : ''}Chọn đủ nhà cung cấp, chi nhánh, ngày phiếu là phần mềm đối soát ngay.</div>
                        : !c ? <div className="muted">Hoá đơn {v.invoice.no} chưa có ở MH22 — nhập Excel / quét hoá đơn ở <Link to="/purchasing/supplier-invoices">MH22</Link> để đối soát từng dòng.</div>
                        : <div className={c.code === 'inv_diff' ? 'purchase-bad' : c.code === 'inv_match' ? 'purchase-ok' : 'muted'}>{c.code === 'inv_match' ? '✓ ' : c.code === 'inv_diff' ? '⚠ ' : ''}{c.text}</div>}
                    </div>
                  );
                })()}
                {a?.refOrder && (
                  <div className="purchase-panel">
                    <h4>Đối chiếu 3 bên: đơn đặt {a.refOrder.docNo} ↔ phiếu nhập ↔ hoá đơn</h4>
                    <table className="purchase-mini"><thead><tr><th>Mã hàng</th><th className="num">SL đặt</th><th className="num">SL nhận</th><th className="num">Giá đặt</th><th className="num">Giá HĐ</th><th>Kết quả</th></tr></thead><tbody>
                      {[...new Set([...a.refOrder.lines, ...v.lines].filter((l) => l.lineType === 'buy').map((l) => l.sku))].map((sku) => {
                        const o = a.refOrder!.lines.filter((l) => l.sku === sku && l.lineType === 'buy'); const r = v.lines.filter((l) => l.sku === sku && l.lineType === 'buy');
                        const oq = o.reduce((s, l) => s + l.qty, 0), rq = r.reduce((s, l) => s + l.qty, 0), op = o[0]?.price ?? 0, rp = r[0]?.price ?? 0;
                        return <tr key={sku}><td className="mono">{sku}</td><td className="num">{oq}</td><td className={`num ${oq !== rq ? 'purchase-bad' : ''}`}>{rq}</td><td className="num">{fmt(op)}</td><td className={`num ${op !== rp ? 'purchase-bad' : ''}`}>{fmt(rp)}</td><td>{oq === rq && op === rp ? <span className="purchase-ok">✓</span> : <span className="purchase-bad">lệch</span>}</td></tr>;
                      })}
                    </tbody></table>
                  </div>
                )}
              </fieldset>
            )}

            {tab === 'accounting' && (
              <>
                {stored?.links.length ? (
                  <Alert tone="ok" style={{ marginBottom: 8 }}>
                                                      Đã ghi sổ: {stored.links.map((l) => `${l.role} ${l.docNo}`).join(' · ')} — xem bút toán ở <b>Chứng từ kế toán</b> (ACC14) theo số chứng từ.
                                                    </Alert>
                ) : null}
                <div className="purchase-panel">
                  <h4>Bút toán {stored?.links.length ? 'đã ghi' : 'sẽ ghi khi duyệt'} (tài khoản theo cấu hình của đơn vị)</h4>
                  <table className="purchase-mini"><thead><tr><th>Nợ</th><th>Có</th><th className="num">Số tiền</th><th>Diễn giải</th></tr></thead><tbody>
                    {(a?.entries ?? []).map((e, i) => <tr key={i}><td className="mono">{e.debit}</td><td className="mono">{e.credit}</td><td className="num">{vnd(e.amount)}</td><td>{e.text}</td></tr>)}
                    {!(a?.entries ?? []).length && <tr><td colSpan={4} className="muted">{v.kind === 'order' ? 'Đơn đặt hàng không ghi sổ (chỉ giữ hạn mức).' : analyzing ? 'Đang tính…' : 'Chưa đủ thông tin.'}</td></tr>}
                    {(a?.prepayment ?? 0) > 0 && <tr><td colSpan={4} className="muted">Đối trừ ứng trước {vnd(a!.prepayment)}: cùng tài khoản phải trả nên không sinh bút toán — chỉ trừ khoản công nợ.</td></tr>}
                    {calc.paymentDiscountExpected ? <tr><td colSpan={4} className="muted">CKTT {vnd(calc.paymentDiscountExpected)} chỉ ghi khi trả đúng hạn (phiếu Trả tiền NCC): Nợ 331 / Có 515.</td></tr> : null}
                  </tbody></table>
                </div>
                {v.allocation?.length ? (
                  <div className="purchase-panel">
                    <h4>Phân bổ theo mã hàng</h4>
                    <table className="purchase-mini"><thead><tr><th>Mã hàng</th><th>Tên</th><th className="num">Số tiền</th></tr></thead><tbody>
                      {v.allocation.map((x) => <tr key={x.sku}><td className="mono">{x.sku}</td><td>{x.name}</td><td className="num">{vnd(x.amount)}</td></tr>)}
                    </tbody></table>
                  </div>
                ) : null}
              </>
            )}

            {tab === 'history' && <div className="purchase-panel">{v.docNo && !v.id.startsWith('new-') ? <HistoryPanel docNo={v.docNo} title={`Lịch sử phiếu ${v.docNo}: ai tạo / sửa / duyệt, lúc nào, đổi gì`} /> : <div className="muted">Phiếu chưa ghi.</div>}</div>}
            {tab === 'supplier-files' && <div className="purchase-panel"><h4>Tệp của nhà cung cấp {v.partnerCode ? `${v.partnerCode} — ${names.partnerName(v.partnerCode)}` : ''} (hợp đồng, phụ lục, báo giá, CO / CQ… — dùng chung mọi phiếu của NCC, xem cả ở hồ sơ NCC)</h4>
              {v.partnerCode ? <Attachments ownerType="partner" ownerId={v.partnerCode} defaultKind="contract" /> : <div className="muted">Chọn nhà cung cấp trước.</div>}</div>}
            {tab === 'files' && <div className="purchase-panel"><h4>Tệp đính kèm của phiếu (hoá đơn, biên bản, CO / CQ, biên bản…)</h4><Attachments ownerType="document" ownerId={v.id} defaultKind="invoice" /></div>}

            {tab === 'cost' && (
              <div className="purchase-panel">
                <h4>Giá vốn thực tế từng dòng (trước thuế)</h4>
                <table className="purchase-mini"><thead><tr><th>Mã</th><th>Loại dòng</th><th className="num">SL</th><th className="num">Đơn giá gốc</th><th className="num">CK dòng</th><th className="num">CK đơn phân bổ</th><th className="num">Sau CK trước thuế</th><th className="num">Giá vốn / ĐVT</th></tr></thead><tbody>
                  {calc.lines.map((l) => <tr key={l.lineKey}><td className="mono">{l.sku}</td><td>{LINE_TYPE[l.lineType]}</td><td className="num">{fmt(l.qty)}</td><td className="num">{fmt(l.price)}</td><td className="num">{fmt(l.lineDiscount)}</td><td className="num">{fmt(l.orderDiscount)}</td><td className="num">{fmt(l.beforeTax)}</td><td className="num"><b>{l.lineType === 'gift_consumer' ? '—' : fmt(l.realUnitCost)}</b></td></tr>)}
                </tbody></table>
                <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>KM người bán chia vào giá: SL tăng, giá trị không đổi → giá vốn đơn vị giảm. Chi phí mua hàng và thưởng cuối kỳ phân bổ thêm ở màn "Phân bổ & giá vốn thực tế" (MH07).</div>
              </div>
            )}
          </div>

          <PurchaseAssistant analyzing={analyzing} prog={prog} recon={recon} v={v} onClose={onClose} onOpen={onOpen} data={data} a={a} checks={checks} blocking={blocking} setSelKey={setSelKey} setTab={setTab} isGoods={isGoods} isGiftDoc={isGiftDoc} sel={sel} fixedOf={fixedOf} unitsOf={unitsOf} toDocBasis={toDocBasis} names={names} readOnly={readOnly} applyLastPrice={applyLastPrice} board={board} promoAction={promoAction} togglePromo={togglePromo} setPromoOpen={setPromoOpen} calc={calc} />
        </div>
        <div className="purchase-sheet-foot">
          <span className="grow">{err ? <span className="purchase-bad">{err}</span> : problems.length && !readOnly ? <span className="muted">Chưa ghi được: {problems.join(' · ')}</span> : blocking.length && !readOnly ? <span className="purchase-bad">Còn {blocking.length} cảnh báo chặn duyệt{creditOnly ? ' — cần người có quyền bấm Duyệt ngoại lệ' : ''}</span> : null}</span>
          {/* In bản đã ghi (máy chủ trả số liệu) — có ở cả chế độ xem; phiếu mới phải Ghi trước. */}
          {!v.id.startsWith('new-') && <span data-view-ok><PrintButton screen="MH03" memoryKey={`MH03:${(stored ?? v).kind}`} templates={printTemplatesOf(stored ?? v)} title={dirty ? 'In theo nội dung đã ghi (sửa xong bấm Ghi rồi mới in)' : 'In phiếu'}
            getDocs={() => loadPrintDoc(v.id, { names, docs: data.docs }).then((p) => [p])} /></span>}
          {!readOnly && <Button disabled={busy || problems.length > 0} onClick={() => void save()}>Ghi</Button>}
          {viewing && !frozen && <Button variant="primary" onClick={() => setViewing(false)}>Sửa</Button>}
          {!frozen && v.status === 'draft' && <Button disabled={busy || problems.length > 0} onClick={() => void act((id) => purchaseApi.submit(id))}>Gửi duyệt</Button>}
          {!frozen && <button className={`btn ${viewing ? '' : 'btn-primary'}`} disabled={busy || problems.length > 0 || blocking.length > 0 || !a} title={blocking.map((c) => c.text).join('\n')} onClick={() => void act((id) => purchaseApi.approve(id))}>Duyệt (ghi sổ)</button>}
          {!frozen && creditOnly && <Button variant="danger" disabled={busy || problems.length > 0} onClick={() => {
                              const reason = window.prompt(`Duyệt ngoại lệ (${blocking.map((c) => (c.code === 'po_none' ? 'nhập ngoài đơn' : c.code === 'code_swap' ? 'đổi mã so với đơn' : 'vượt hạn mức')).filter((x, i, a) => a.indexOf(x) === i).join(', ')}) — nhập lý do (ghi vào nhật ký, người duyệt chịu trách nhiệm):`);
                              if (reason) void act((id) => purchaseApi.override(id, reason));
                            }}>Duyệt ngoại lệ</Button>}
          {v.status === 'approved' && v.outsideOrder?.by && !v.outsideOrder.reviewedBy && <Button disabled={busy} title="Kế toán đã kiểm phiếu nhập ngoài đơn này (đối chiếu biên bản giao hàng, hoá đơn…) — bỏ khỏi việc cần làm" onClick={() => {
                              const note = window.prompt('Rà soát phiếu nhập ngoài đơn — ghi chú (tuỳ chọn):', '');
                              if (note !== null) void act((id) => purchaseApi.reviewOutside(id, note), false);
                            }}>Đã rà soát nhập ngoài đơn</Button>}
          {v.status === 'approved' && <Button disabled={busy} onClick={() => { if (window.confirm('Bỏ duyệt: các chứng từ kế toán của phiếu này sẽ bị huỷ (đảo bút toán bằng số âm), phiếu về nháp. Tiếp tục?')) void act((id) => purchaseApi.unapprove(id), false); }}>Bỏ duyệt</Button>}
          {v.status !== 'cancelled' && !v.id.startsWith('new-') && v.status !== 'approved' && <Button disabled={busy} onClick={() => { if (window.confirm('Huỷ phiếu này?')) void act((id) => purchaseApi.cancel(id), false); }}>Huỷ phiếu</Button>}
          <Button onClick={onClose}>Thoát</Button>
        </div>
      </div>
    </div>
  );
}
