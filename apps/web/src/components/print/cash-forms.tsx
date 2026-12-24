/** Mẫu in tiền: phiếu thu, phiếu chi, uỷ nhiệm chi. */
import type { ReactNode } from 'react';
import { date } from '@/lib/format';
import { Dots, Fields, Foot, OrgHead, Signs, Title, m, words, type Row, type Sign } from './blocks';
import type { PrintCtx } from './PrintHost';

/* ------------------------------------------------------------------ Phiếu thu / chi */

/** Một dòng góc Nợ / Có: tài khoản (hoặc nhãn "Thuế") và số tiền. */
export type AccAmount = [string, number];

export interface CashData {
  kind: 'receipt' | 'payment';
  branchCode: string; docNo: string; date: string;
  /** Họ tên người nộp / nhận tiền. */
  person: string; unit?: string; address?: string; reason: string;
  amount: number;
  /** Góc Nợ / Có; rỗng thì in dòng chấm để ghi tay. */
  debit: AccAmount[]; credit: AccAmount[];
  /** Dòng thêm sau "Số tiền" (vd chiết khấu thanh toán). */
  extraRows?: Row[];
  /** Phiếu chi chung: bảng diễn giải thay cho dòng "Số tiền". */
  table?: ReactNode;
  attach?: ReactNode;
  signs: Sign[];
  /** In 2 liên trên một tờ A4: số thứ tự liên. */
  half?: number;
  footText?: string;
}

export const CASH_SIGNS: Record<CashData['kind'], Sign[]> = {
  receipt: [{ title: 'Giám đốc', note: '(Ký, họ tên, đóng dấu)' }, { title: 'Kế toán trưởng' }, { title: 'Người nộp tiền' }, { title: 'Người lập phiếu' }, { title: 'Thủ quỹ' }],
  payment: [{ title: 'Giám đốc', note: '(Ký, họ tên, đóng dấu)' }, { title: 'Kế toán trưởng' }, { title: 'Thủ quỹ' }, { title: 'Người lập phiếu' }, { title: 'Người nhận tiền' }],
};

/** Góc Nợ / Có kèm số tiền như phiếu phần mềm cũ ("Nợ: 1111 231.000.000"). */
export function AccSide({ debit, credit }: { debit: AccAmount[]; credit: AccAmount[] }) {
  const row = (label: string, xs: AccAmount[]) => <div className="sheet-acc"><span>{label}</span><span>{xs.length ? xs.map(([a, n]) => <div key={a}>{a}<i>{m(n)}</i></div>) : '..........'}</span></div>;
  return <>{row('Nợ:', debit)}{row('Có:', credit)}</>;
}

/** Phiếu thu 01-TT / Phiếu chi 02-TT (rdlcPhieuThu / rdlcPhieuChi, Phieuchi.rpt, Phieuchichung.rpt). */
export function CashForm({ c, ctx }: { c: CashData; ctx: PrintCtx }) {
  const rec = c.kind === 'receipt';
  return (
    <div className={c.half ? 'sheet-half' : undefined}>
      <OrgHead ctx={ctx} branchCode={c.branchCode} form={rec ? 'Mẫu số 01 - TT' : 'Mẫu số 02 - TT'} />
      <Title title={rec ? 'PHIẾU THU' : 'PHIẾU CHI'} date={c.date} copy={c.half} copies={c.half ? 2 : undefined} copyLabels={['Lưu', rec ? 'Giao người nộp tiền' : 'Giao người nhận tiền']}
        side={<><div>Quyển số: ..........</div><div>Số: <b>{c.docNo}</b></div><AccSide debit={c.debit} credit={c.credit} /></>} />
      <Fields rows={[
        [rec ? 'Họ và tên người nộp tiền' : 'Họ và tên người nhận tiền', c.person],
        ...(c.unit && c.unit !== c.person ? [['Đơn vị', c.unit] as Row] : []),
        ['Địa chỉ', c.address ?? ''],
        [rec ? 'Lý do nộp' : 'Lý do chi', c.reason],
        ...(c.table ? [] : [['Số tiền', <><b>{m(c.amount)}</b> đồng &nbsp;<i>(Viết bằng chữ): {words(c.amount)}</i></>] as Row]),
        ...(c.extraRows ?? []),
        ...(c.table ? [] : [['Kèm theo', <>{c.attach || '..........'} &nbsp;Chứng từ gốc</>] as Row]),
      ]} />
      {c.table && <>{c.table}<div className="sheet-words">Số tiền viết bằng chữ: <i>{words(c.amount)}</i></div><div className="sheet-words">Kèm theo: {c.attach || '..........'} &nbsp;Chứng từ gốc</div></>}
      <Signs date={c.date} items={c.signs} />
      <div className="sheet-words">Đã nhận đủ số tiền (viết bằng chữ): <Dots w="60%" /></div>
      <div className="sheet-note">+ Tỷ giá ngoại tệ (vàng bạc, đá quý): .................... + Số tiền quy đổi: ....................</div>
      {!c.half && <Foot ctx={ctx} text={c.footText} />}
    </div>
  );
}

/** Hai liên của một phiếu trên một tờ A4, ngăn bằng đường cắt. */
export const TwoCopies = ({ render }: { render: (copy: number) => ReactNode }) => <>{render(1)}<div className="sheet-cut" />{render(2)}</>;

/* ------------------------------------------------------------------ Ủy nhiệm chi */

export interface UncParty { name: string; accountNo?: string; bankName?: string; bankBranch?: string; address?: string }

export interface UncData { no: string; date?: string; payer: UncParty; payee: UncParty; amount: number; description: string; note?: ReactNode }

/** Ủy nhiệm chi — bố cục chung mẫu các ngân hàng (rdlcPhieuBaoNoVCBCP / NHCT05 / NHND2x / TPB, rptUNC001…003). */
export function UncForm({ u }: { u: UncData }) {
  const bankText = (p: UncParty) => (p.bankName ? `${p.bankName}${p.bankBranch ? ` — ${p.bankBranch}` : ''}` : '');
  return (
    <>
      <div className="sheet-row">
        <div><b>{u.payer.bankName || 'NGÂN HÀNG'}</b>{u.payer.bankBranch ? <div>Chi nhánh {u.payer.bankBranch}</div> : null}</div>
        <div className="sheet-right">Số / No: <b>{u.no || '..........'}</b><div>Lập ngày / Date: {u.date ? date(u.date) : '...../...../.........'}</div></div>
      </div>
      <Title title="ỦY NHIỆM CHI" sub={<span className="sheet-note">PAYMENT ORDER — Chuyển khoản, chuyển tiền thư, điện</span>} />
      <div className="sheet-box">
        <Fields rows={[['Tên đơn vị trả tiền (Payer)', <b>{u.payer.name}</b>], ['Số tài khoản (Account No.)', u.payer.accountNo ?? ''], ['Tại ngân hàng (At bank)', bankText(u.payer)]]} />
      </div>
      <div className="sheet-box" style={{ marginTop: 6 }}>
        <Fields rows={[
          ['Tên đơn vị nhận tiền (Payee)', u.payee.name ? <b>{u.payee.name}</b> : ''],
          ['Số tài khoản (Account No.)', u.payee.accountNo ?? ''],
          ['Tại ngân hàng (At bank)', bankText(u.payee)],
          ...(u.payee.address !== undefined ? [['Địa chỉ', u.payee.address] as Row] : []),
        ]} />
      </div>
      <div className="sheet-row" style={{ marginTop: 6 }}>
        <div style={{ flex: 1 }}><Fields rows={[['Số tiền bằng chữ (Amount in words)', <i>{words(u.amount)}</i>], ['Nội dung (Details of payment)', u.description]]} /></div>
        <div className="sheet-box sheet-center" style={{ minWidth: 170 }}>SỐ TIỀN BẰNG SỐ<br /><span className="sheet-note">(Amount in figures)</span><div style={{ fontSize: '1.3em' }}><b>{m(u.amount)}</b></div></div>
      </div>
      <div className="sheet-center" style={{ marginTop: 10, display: 'grid', gridTemplateColumns: '2fr 1fr 1fr' }}><b>ĐƠN VỊ TRẢ TIỀN</b><b>NGÂN HÀNG A</b><b>NGÂN HÀNG B</b></div>
      <Signs keep items={[{ title: 'Kế toán', note: '(Accountant)' }, { title: 'Chủ tài khoản', note: '(Account holder)' }, { title: 'Ghi sổ ngày', note: '..........' }, { title: 'Ghi sổ ngày', note: '..........' }]} />
      {u.note && <div className="sheet-note">{u.note}</div>}
    </>
  );
}
