/** Mẫu in kho: phiếu nhập, phiếu xuất; hoá đơn khổ nhỏ. */
import type { ReactNode } from 'react';
import { date } from '@/lib/format';
import { Dots, Fields, Foot, OrgHead, Signs, Table, Title, m, mb, qty, sumQty, words, type Col, type Row, type Sign } from './blocks';
import type { PrintCtx } from './PrintHost';
import { usePrintOverrides } from './overrides';

/* ------------------------------------------------------------------ Phiếu nhập / xuất kho */

export interface StockLine { sku: string; name: ReactNode; unit: string; qty: number; actual?: number; price?: number; amount?: number; lot?: string }

export interface StockData {
  dir: 'in' | 'out';
  branchCode: string; docNo: string; date: string;
  /** Người giao (nhập) / người nhận hàng (xuất). */
  person: string; reason: string; warehouse: string; note?: string;
  lines: StockLine[];
  /**
   *  value  có đơn giá, thành tiền, tổng bằng chữ;
   *  blank  cột giá để trống cho kế toán ghi giá vốn;
   *  none   phiếu cho thủ kho: thay cột giá bằng Số lô / HSD và Ghi chú.
   */
  price: 'value' | 'blank' | 'none';
  debit?: string; credit?: string;
  totalNote?: ReactNode; attach?: string;
  signs?: Sign[];
  compact?: boolean;
}

const STOCK_SIGNS: Record<StockData['dir'], Sign[]> = {
  in: [{ title: 'Người lập phiếu' }, { title: 'Người giao hàng' }, { title: 'Thủ kho' }, { title: 'Kế toán trưởng', note: '(Hoặc bộ phận có nhu cầu nhập)' }],
  out: [{ title: 'Người lập phiếu' }, { title: 'Người nhận hàng' }, { title: 'Thủ kho' }, { title: 'Kế toán trưởng', note: '(Hoặc bộ phận có nhu cầu xuất)' }, { title: 'Giám đốc' }],
};

/** Phiếu nhập kho 01-VT / Phiếu xuất kho 02-VT (rptPhieunhapkho*.rpt). */
export function StockForm({ s, ctx }: { s: StockData; ctx: PrintCtx }) {
  const inn = s.dir === 'in';
  const total = s.lines.reduce((a, l) => a + (l.amount ?? 0), 0);
  const head: Col<StockLine>[] = [{ h: 'STT', w: 28, center: true, v: (_, i) => i + 1 }];
  const qtyCols: Col<StockLine>[] = [
    { h: 'SL theo chứng từ', w: 58, num: true, v: (l) => qty(l.qty) },
    { h: inn ? 'SL thực nhập' : 'SL thực xuất', w: 58, num: true, v: (l) => qty(l.actual) },
  ];
  const cols: Col<StockLine>[] = s.price === 'none' ? [
    ...head,
    { h: 'Mã số', w: 84, v: (l) => l.sku },
    { h: 'Tên, nhãn hiệu, quy cách hàng hoá', v: (l) => l.name },
    { h: 'ĐVT', w: 42, center: true, v: (l) => l.unit },
    { h: 'Số lô / HSD', w: 100, v: (l) => l.lot ?? '' },
    ...qtyCols,
    { h: 'Ghi chú', w: 90, v: () => '' },
  ] : [
    ...head,
    { h: 'Tên, nhãn hiệu, quy cách, phẩm chất vật tư, dụng cụ, sản phẩm, hàng hoá', v: (l) => <>{l.name}{l.lot ? <div className="sheet-bill-sub">{l.lot}</div> : null}</> },
    { h: 'Mã số', w: s.compact ? 70 : 84, v: (l) => l.sku },
    { h: 'ĐVT', w: 42, center: true, v: (l) => l.unit },
    ...qtyCols,
    { h: 'Đơn giá', w: 74, num: true, v: (l) => (s.price === 'value' ? mb(l.price ?? (l.qty && l.amount ? Math.round(l.amount / l.qty) : 0)) : '') },
    { h: 'Thành tiền', w: 88, num: true, v: (l) => (s.price === 'value' ? mb(l.amount) : '') },
  ];
  const n = s.price === 'none' ? 5 : 4;
  const foot = <tr><td colSpan={n} className="c">Cộng</td><td className="num">{qty(sumQty(s.lines))}</td>{cols.slice(n + 1).map((_, i) => <td key={i} className="num">{s.price === 'value' && i === cols.length - n - 2 ? m(total) : ''}</td>)}</tr>;
  return (
    <>
      <OrgHead ctx={ctx} branchCode={s.branchCode} form={inn ? 'Mẫu số 01 - VT' : 'Mẫu số 02 - VT'} />
      <Title title={inn ? 'PHIẾU NHẬP KHO' : 'PHIẾU XUẤT KHO'} date={s.date} no={s.docNo}
        side={s.price === 'none' ? undefined : <><div>Nợ: {s.debit || '..........'}</div><div>Có: {s.credit || '..........'}</div></>} />
      <Fields rows={[
        [inn ? 'Họ và tên người giao' : 'Họ và tên người nhận hàng', s.person],
        [inn ? 'Theo' : 'Lý do xuất kho', s.reason],
        [inn ? 'Nhập tại kho' : 'Xuất tại kho (ngăn lô)', s.warehouse],
        ...(s.note && !s.compact ? [['Ghi chú', s.note] as Row] : []),
      ]} />
      <Table compact={s.compact} rows={s.lines} minRows={s.compact ? 0 : 3} cols={cols} foot={foot} />
      {s.price !== 'none' && <div className="sheet-words">Tổng số tiền (viết bằng chữ): {s.price === 'value' ? <i>{words(total)}</i> : <Dots w="62%" />}{s.totalNote}</div>}
      <div className="sheet-words">Số chứng từ gốc kèm theo: {s.attach || '..........'}</div>
      <Signs date={s.date} items={s.signs ?? STOCK_SIGNS[s.dir]} />
      {!s.compact && <Foot ctx={ctx} />}
    </>
  );
}

/* ------------------------------------------------------------------ Phiếu giấy cuộn 80mm */

export interface BillData {
  branchCode: string; title: string; docNo: string; date: string;
  /** Các dòng đầu phiếu: "KH: Khách lẻ", "Lý do: …". */
  info: string[];
  lines: { name: string; sub: string; amount: number }[];
  /** Phần cộng: [nhãn, số tiền, in đậm]. */
  totals: [string, number, boolean?][];
  footer?: ReactNode;
}

/** Phiếu giấy cuộn 80mm (rptBanhoadon8cm.rpt, rptMuahoantra_8cm.rpt). */
export function BillForm({ b, ctx }: { b: BillData; ctx: PrintCtx }) {
  const ov = usePrintOverrides();
  return (
    <div className="sheet-bill">
      <div className="sheet-center"><b>{ctx.org.name}</b><div>{ctx.branchName(b.branchCode)}</div>{ctx.org.address && <div>{ctx.org.address}</div>}{ctx.org.phone && <div>ĐT: {ctx.org.phone}</div>}</div>
      <h1 className="sheet-center">{ov.title || b.title}</h1>
      <div>Số: {b.docNo} · {date(b.date)}</div>
      {b.info.map((x, i) => <div key={i}>{x}</div>)}
      <table className="sheet-bill-lines">
        <tbody>{b.lines.map((l, i) => <tr key={i}><td>{l.name}<div className="sheet-bill-sub">{l.sub}</div></td><td className="sheet-right">{m(l.amount)}</td></tr>)}</tbody>
      </table>
      {b.totals.map(([k, v, bold], i) => <div key={i} className="sheet-row">{bold ? <><b>{k}</b><b>{m(v)}</b></> : <><span>{k}</span><span>{m(v)}</span></>}</div>)}
      {b.footer}
    </div>
  );
}
