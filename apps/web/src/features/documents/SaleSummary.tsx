/** Chân phiếu bán / trả. */
import { date, money } from '@/lib/format';
import { Field, FormGrid, FormTabs, GroupBox } from '@/components/FormBlocks';
import { type FormDocType, type HistoryRow, type ViewMode, MAIN_TAB, STATUS_TEXT } from './sale-form-common';

/** Chân phiếu bán / trả: hoá đơn, thanh toán, tổng cộng. */
export function SaleSummary({ isStock, docType, headTab, setHeadTab, head, taxHead, isSale, offsetRows, isReturn, history, midTab, setMidTab, view, setView, paid, lineGrid, historyPanel, onOpenDoc, isTrade, partner, mobile, inv, p, beforeTax, tax, total, saleDiscount, stockTotal }: {
  isStock: boolean;
  docType: FormDocType;
  headTab: "main" | "tax";
  setHeadTab: React.Dispatch<React.SetStateAction<"main" | "tax">>;
  head: JSX.Element;
  taxHead: JSX.Element;
  isSale: boolean;
  offsetRows: { id?: string; docNo: string; docDate: string; amount: number; status: string; }[];
  isReturn: boolean;
  history: HistoryRow[];
  midTab: "lines" | "offset" | "history";
  setMidTab: React.Dispatch<React.SetStateAction<"lines" | "offset" | "history">>;
  view: ViewMode;
  setView: (v: ViewMode) => void;
  paid: number;
  lineGrid: JSX.Element;
  historyPanel: JSX.Element;
  onOpenDoc: ((id: string) => void) | undefined;
  isTrade: boolean;
  partner: any;
  mobile: any;
  inv: any;
  p: any;
  beforeTax: number;
  tax: number;
  total: number;
  saleDiscount: number;
  stockTotal: number;
}) {
  return (
    <div style={{ display: 'grid', gap: 6 }}>
      {/* ---- Phần đầu ---- */}
      <div>
        <FormTabs tabs={isStock ? [['main', MAIN_TAB[docType]]] : [['main', MAIN_TAB[docType]], ['tax', 'Thuế']]} value={headTab} onChange={setHeadTab} />
        {headTab === 'main' || isStock ? head : taxHead}
      </div>

      {/* ---- Chi tiết hóa đơn ---- */}
      <GroupBox title={isSale ? 'Chi tiết hóa đơn' : 'Chi tiết phiếu'}>
        <div className="row" style={{ alignItems: 'center', marginBottom: 2, fontSize: 12 }}>
          {/* Thẻ đối trừ chỉ hiện khi có: phiếu bán — phiếu hoàn đã đối trừ vào; phiếu hoàn — phiếu bán được đối trừ cho. */}
          <FormTabs tabs={!isSale ? [['lines', docType === 'purchase' ? 'Chi tiết phiếu nhập kho' : 'Chi tiết phiếu']] : [
            ['lines', 'Chi tiết hóa đơn'],
            ...(offsetRows.length ? [['offset', `${isReturn ? 'Đối trừ cho phiếu bán' : 'Đối trừ phiếu hoàn'} (${offsetRows.length})`] as ['offset', string]] : []),
            ['history', `Lịch sử thanh toán (${history.length})`],
          ]} value={midTab} onChange={setMidTab} />
          <span className="spacer" />
          {isSale && (
            <>
              <span className="muted">Kiểu xem:</span>&nbsp;
              <select value={view} onChange={(e) => setView(e.target.value as ViewMode)} style={{ fontSize: 12, height: 24, marginRight: 12 }} title="Chỉ đổi cách hiển thị dòng hàng, không đổi số hạch toán">
                <option value="retail">Giá bán cho khách (có CK)</option>
                <option value="tax">Theo hoá đơn gửi thuế (có thuế)</option>
              </select>
            </>
          )}
          {!isStock && <><span>Đã thanh toán:</span>&nbsp;<span className="form-block-value" style={{ display: 'inline-flex', justifyContent: 'flex-end', minWidth: 104 }}>{money(paid)}</span></>}
        </div>
        {!isSale ? lineGrid : midTab === 'history' ? historyPanel : midTab === 'offset' && offsetRows.length ? (
          // Phiếu bán: tiền của phiếu hoàn (đổi trả tại quầy) đối trừ vào phiếu này khi thanh toán.
          // Phiếu hoàn: phiếu bán mà tiền hàng trả lại đã đối trừ cho. Bấm số phiếu để mở.
          <table className="grid">
            <thead><tr><th>Ngày</th><th>{isReturn ? 'Số phiếu bán' : 'Số phiếu hoàn'}</th><th className="num">Số tiền đối trừ</th><th>Trạng thái</th></tr></thead>
            <tbody>
              {offsetRows.map((x, i) => (
                <tr key={i} className={x.id && onOpenDoc ? 'clickable' : ''} onClick={() => x.id && onOpenDoc?.(x.id)} title={x.id ? 'Bấm để mở phiếu' : 'Phiếu chưa có trong phần mềm kế toán'}>
                  <td>{x.docDate ? date(x.docDate) : ''}</td>
                  <td className="mono">{x.id ? <u>{x.docNo}</u> : x.docNo}</td>
                  <td className="num">{money(x.amount)}</td>
                  <td>{x.status ? <span className={x.status === 'posted' ? 'text-ok' : x.status === 'pending' ? 'text-warn' : 'text-bad'}>{STATUS_TEXT[x.status] ?? x.status}</span> : <span className="muted">Kèm phiếu</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : lineGrid}
      </GroupBox>

      {/* ---- Phần dưới ---- */}
      <div style={{ display: 'grid', gridTemplateColumns: isStock ? 'minmax(0, 1.6fr) minmax(0, 2fr) minmax(200px, 1fr)' : 'minmax(0, 2.5fr) minmax(0, 1.6fr) minmax(0, 1.2fr) minmax(200px, 1fr)', gap: 6 }}>
        {isTrade && (
          <GroupBox title="Nhà cung cấp">
            <FormGrid cols={2}>
              <Field label="Mã NCC" labelWidth={84}><span className="mono">{partner.code ?? ''}</span></Field>
              <Field label="Tên NCC" labelWidth={60}>{partner.name ?? ''}</Field>
              <Field label="Địa chỉ" labelWidth={84} span={2}>{partner.address ?? ''}</Field>
              <Field label="Tel" labelWidth={84}>{partner.phone ?? ''}</Field>
              <Field label="MST" labelWidth={60}>{partner.taxCode ?? ''}</Field>
            </FormGrid>
          </GroupBox>
        )}
        {isSale && <GroupBox title={isReturn ? 'Khách hàng' : 'Thông tin khách hàng'}>
          <FormGrid cols={2}>
            <Field label="Mã KH" labelWidth={84}><span className="mono">{partner.code ?? ''}</span></Field>
            <Field label="Tên KH" labelWidth={60}>{partner.name ?? 'Khách lẻ'}</Field>
            <Field label={isReturn ? 'Địa chỉ' : 'Địa chỉ NR'} labelWidth={84} span={2}>{partner.address ?? ''}</Field>
            <Field label="Tel" labelWidth={84}>{partner.phone ?? ''}</Field>
            <Field label="Mob" labelWidth={60}>{mobile}</Field>
            <Field label={isReturn ? 'Đơn vị/Cty' : 'Người đại diện'} labelWidth={84}>{inv?.buyerLegalName ?? ''}</Field>
            <Field label="MST" labelWidth={60}>{partner.taxCode ?? ''}</Field>
          </FormGrid>
        </GroupBox>}
        <GroupBox title="Nhân viên">
          <FormGrid cols={1}>
            <Field label="Mã NV" labelWidth={60}><span className="mono">{p.employee?.code ?? ''}</span></Field>
            <Field label="Tên NV" labelWidth={60}>{p.employee?.name ?? ''}</Field>
          </FormGrid>
        </GroupBox>
        <GroupBox title="Ghi chú">
          <div className="form-block-value" style={{ height: 'auto', minHeight: 70, alignItems: 'flex-start', whiteSpace: 'pre-wrap', padding: '3px 6px', fontSize: 12 }}>{p.description}</div>
        </GroupBox>
        <GroupBox title="Tổng cộng">
          <div style={{ display: 'grid', gridTemplateColumns: '70px 1fr', gap: '2px 6px', fontSize: 12 }}>
            {isStock ? (
              <span className="muted">Giá trị</span>
            ) : !isSale ? (
              <>
                <span className="muted">Tiền hàng</span><b style={{ textAlign: 'right' }}>{money(Math.abs(beforeTax))}</b>
                <span className="muted">Thuế</span><b style={{ textAlign: 'right' }}>{money(Math.abs(tax))}</b>
              </>
            ) : view === 'retail' ? (
              <>
                {/* Tiền hàng theo giá bán cho khách (gồm thuế, trước CK) − Chiết khấu = Tổng tiền; thuế là phần nằm trong đó. */}
                <span className="muted">Tiền hàng</span><b style={{ textAlign: 'right' }}>{money(total + saleDiscount)}</b>
                <span className="muted">Chiết khấu</span><b style={{ textAlign: 'right' }}>{money(saleDiscount)}</b>
                <span className="muted">Gồm thuế</span><b style={{ textAlign: 'right' }}>{money(tax)}</b>
              </>
            ) : (
              <>
                <span className="muted">Tiền hàng</span><b style={{ textAlign: 'right' }}>{money(beforeTax)}</b>
                <span className="muted">Thuế</span><b style={{ textAlign: 'right' }}>{money(tax)}</b>
              </>
            )}
            {isStock
              ? <b style={{ textAlign: 'right', fontSize: 16, color: 'var(--brand, #0b5cad)' }}>{money(stockTotal)}</b>
              : <><span className="muted">Tổng tiền</span><b style={{ textAlign: 'right', fontSize: 16, color: 'var(--brand, #0b5cad)' }}>{money(Math.abs(total))}</b></>}
          </div>
        </GroupBox>
      </div>
    </div>
  );
}
