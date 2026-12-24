/** Mẫu in chứng từ tiền: phiếu chi, uỷ nhiệm chi, phân bổ, chiết khấu. */
import { COST_TYPES, amountTax, type Entry } from '@ketoan/contracts/mua-hang';
import { CASH_SIGNS, Dots, Fields, Foot, OrgHead, Signs, Table, Title, invoiceText, m, mb, opt, words, type CashData, type PrintCtx, type UncData } from '@/components/print';
import { KIND_LABEL } from '../du-lieu';
import './mauIn.css';
import { type PhieuIn, nccText, rate, dayLower } from './mauInChung';

/* ------------------------------------------------------------------ chi tiền */

/** Góc Nợ / Có của phiếu chi theo bút toán chi tiền (tài khoản thật của đơn vị); không có bút toán thì để trống ghi tay. */
function noCo(es: Entry[]) {
  const group = (k: 'debit' | 'credit') => { const mp = new Map<string, number>(); for (const e of es) mp.set(e[k], (mp.get(e[k]) ?? 0) + e.amount); return [...mp]; };
  return { debit: group('debit'), credit: group('credit') };
}

const lyDoChi = (p: PhieuIn) => {
  const d = p.doc;
  const head = d.kind === 'prepayment' ? `Ứng trước tiền hàng cho ${p.ncc.name}` : d.kind === 'cost' ? `Chi phí mua hàng: ${COST_TYPES[d.costType ?? 'khac']}` : `Trả tiền hàng cho ${p.ncc.name}`;
  return [head, p.lienQuan.length ? `theo phiếu ${p.lienQuan.join(', ')}` : '', d.note].filter(Boolean).join('; ');
};

/** Phiếu chi 02-TT (mẫu chung CashForm): ứng trước / trả tiền NCC (Phieuchi.rpt) — số tiền chi = số tiền trên phiếu (CKTT không chi
 *  tiền); chi phí mua hàng (Phieuchichung.rpt) — bảng diễn giải tiền trước thuế, thuế, cộng. */
export function phieuChi(p: PhieuIn, ctx: PrintCtx): CashData {
  const d = p.doc;
  const base = {
    kind: 'payment' as const, branchCode: d.branchCode, docNo: d.docNo, date: d.docDate, person: p.ncc.contact, unit: nccText(p), address: p.ncc.address,
    reason: lyDoChi(p), ...noCo(p.chiTien), signs: CASH_SIGNS.payment, footText: ctx.branchName(d.branchCode),
  };
  if (d.kind !== 'cost') {
    return { ...base, amount: d.amount ?? 0, attach: p.lienQuan.length ? String(p.lienQuan.length) : '',
      extraRows: opt(d.ckttAmount, 'Chiết khấu thanh toán được hưởng', <>{m(d.ckttAmount)} đồng (trừ vào công nợ, không chi tiền)</>) };
  }
  const tax = amountTax(d);
  const rows = [{ text: lyDoChi(p), amount: d.amount ?? 0, tax }];
  return {
    ...base, amount: (d.amount ?? 0) + tax, attach: d.invoice?.no ? `Hoá đơn ${invoiceText(d.invoice)}` : '', extraRows: opt(d.invoice?.no, 'Hoá đơn', invoiceText(d.invoice)),
    table: <Table compact rows={rows} cols={[
      { h: 'STT', w: 28, center: true, v: (_, i) => i + 1 },
      { h: 'Diễn giải', v: (r) => r.text },
      { h: 'Tiền trước thuế', w: 100, num: true, v: (r) => m(r.amount) },
      { h: 'Thuế suất', w: 56, center: true, v: () => rate(d.taxCode) },
      { h: 'Tiền thuế', w: 86, num: true, v: (r) => mb(r.tax) },
      { h: 'Cộng', w: 100, num: true, v: (r) => m(r.amount + r.tax) },
    ]} foot={<tr><td colSpan={2} className="c">Tổng cộng</td><td className="num">{m(d.amount)}</td><td /><td className="num">{mb(tax)}</td><td className="num"><b>{m((d.amount ?? 0) + tax)}</b></td></tr>} />,
  };
}

/** Ủy nhiệm chi (mẫu chung UncForm, rptUNC001): tài khoản bên trả để trống ghi tay, bên nhận lấy từ hồ sơ NCC. */
export const unc = (p: PhieuIn, ctx: PrintCtx): UncData => ({
  no: p.doc.docNo, date: p.doc.docDate, amount: p.doc.amount ?? 0, description: lyDoChi(p),
  payer: { name: ctx.org.name }, payee: { name: p.ncc.name, accountNo: p.ncc.bankAccount, bankName: p.ncc.bankName, address: p.ncc.address },
});

/** Bảng phân bổ chi phí mua hàng / thưởng vào từng mã hàng (phần máy chủ tính lúc lưu). */
export function PhanBoSheet({ p, ctx }: { p: PhieuIn; ctx: PrintCtx }) {
  const d = p.doc;
  const rows = d.allocation ?? [];
  return (
    <>
      <OrgHead ctx={ctx} branchCode={d.branchCode} />
      <Title title={d.kind === 'cost' ? 'BẢNG PHÂN BỔ CHI PHÍ MUA HÀNG' : 'BẢNG PHÂN BỔ CHIẾT KHẤU / THƯỞNG'} date={d.docDate} no={d.docNo} />
      <Fields rows={[
        [d.kind === 'cost' ? 'Đơn vị cung cấp dịch vụ' : 'Nhà cung cấp', nccText(p)],
        ['Nội dung', d.kind === 'cost' ? `${COST_TYPES[d.costType ?? 'khac']}${d.note ? `; ${d.note}` : ''}` : d.note ?? KIND_LABEL[d.kind]],
        ['Số tiền phân bổ (trước thuế)', <b>{m(d.amount)}</b>],
        ['Tiêu thức phân bổ', d.basis === 'qty' ? 'Theo số lượng' : 'Theo giá trị hàng nhập'],
        ...opt(p.lienQuan.length, 'Các phiếu nhập', p.lienQuan.join(', ')),
      ]} />
      <Table rows={rows} minRows={3} cols={[
        { h: 'STT', w: 28, center: true, v: (_, i) => i + 1 },
        { h: 'Mã hàng', w: 100, v: (r) => r.sku },
        { h: 'Tên hàng hoá', v: (r) => r.name ?? '' },
        { h: 'Số tiền phân bổ', w: 120, num: true, v: (r) => m(r.amount) },
      ]} foot={<tr><td colSpan={3} className="c">Cộng</td><td className="num">{m(rows.reduce((s, r) => s + r.amount, 0))}</td></tr>} />
      <Signs date={d.docDate} items={[{ title: 'Người lập', name: d.createdByName }, { title: 'Kế toán trưởng' }]} />
      <Foot ctx={ctx} />
    </>
  );
}

/** Biên bản xác nhận chiết khấu / thưởng (thưởng doanh số theo chính sách hoặc chiết khấu, giảm giá sau mua). */
export function ChietKhauSheet({ p, ctx }: { p: PhieuIn; ctx: PrintCtx }) {
  const d = p.doc;
  const tax = amountTax(d);
  const total = (d.amount ?? 0) + tax;
  const r = d.rebate;
  return (
    <>
      <OrgHead ctx={ctx} branchCode={d.branchCode} />
      <Title title={r ? 'BIÊN BẢN XÁC NHẬN THƯỞNG DOANH SỐ' : 'BIÊN BẢN XÁC NHẬN CHIẾT KHẤU / GIẢM GIÁ'} date={d.docDate} no={d.docNo} />
      <p className="mh-p">Hôm nay, {dayLower()}, chúng tôi gồm:</p>
      <div className="mh-sec">BÊN A (Bên bán): {p.ncc.name || '..........'}</div>
      <Fields rows={[['Địa chỉ', p.ncc.address], ...opt(p.ncc.taxCode, 'Mã số thuế', p.ncc.taxCode), ['Đại diện', <><Dots /> Chức vụ: ..........................</>]]} />
      <div className="mh-sec">BÊN B (Bên mua): {ctx.org.name}</div>
      <Fields rows={[['Địa chỉ', ctx.org.address], ...opt(ctx.org.taxCode, 'Mã số thuế', ctx.org.taxCode), ['Đại diện', <><Dots /> Chức vụ: ..........................</>]]} />
      <p className="mh-p">
        Hai bên cùng xác nhận số tiền {r ? 'thưởng' : 'chiết khấu / giảm giá'} Bên A dành cho Bên B
        {r ? <> theo chính sách <b>{r.policyCode}</b>, kỳ <b>{r.period}</b></> : null}
        {p.lienQuan.length ? <>, áp cho các phiếu nhập {p.lienQuan.join(', ')}</> : null} như sau:
      </p>
      {r?.detail.length ? <ul className="mh-p">{r.detail.map((x, i) => <li key={i}>{x}</li>)}</ul> : null}
      <Table rows={[d]} cols={[
        { h: 'Nội dung', v: () => d.note || (r ? `Thưởng doanh số kỳ ${r.period}` : 'Chiết khấu / giảm giá sau mua') },
        ...(r ? [{ h: 'Doanh số căn cứ', w: 110, num: true, v: () => mb(r.base) }, { h: 'Tỷ lệ', w: 50, center: true, v: () => (r.rate ? `${r.rate}%` : '') }] : []),
        { h: 'Số tiền trước thuế', w: 110, num: true, v: () => m(d.amount) },
        { h: 'Thuế GTGT', w: 80, num: true, v: () => mb(tax) },
        { h: 'Cộng', w: 110, num: true, v: () => <b>{m(total)}</b> },
      ]} />
      <div className="pd-words">Số tiền viết bằng chữ: <i>{words(total)}</i></div>
      <p className="mh-p">Hình thức thanh toán: trừ vào công nợ Bên B phải trả Bên A{d.invoice?.no ? `, theo hoá đơn điều chỉnh giảm ${invoiceText(d.invoice)}` : tax ? ', Bên A xuất hoá đơn điều chỉnh giảm' : ''}. Biên bản lập thành 02 bản, mỗi bên giữ 01 bản có giá trị như nhau.</p>
      <Signs items={[{ title: 'ĐẠI DIỆN BÊN A', note: '(Ký, họ tên, đóng dấu)' }, { title: 'ĐẠI DIỆN BÊN B', note: '(Ký, họ tên, đóng dấu)' }]} />
      <Foot ctx={ctx} />
    </>
  );
}
