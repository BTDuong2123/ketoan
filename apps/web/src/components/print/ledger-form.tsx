/** Mẫu in sổ, báo cáo. */
import type { ReactNode } from 'react';
import { date } from '@/lib/format';
import { Fields, Foot, OrgHead, Signs, m, type Row, type Sign } from './blocks';
import type { PrintCtx } from './PrintHost';
import { usePrintOverrides } from './overrides';

/* ------------------------------------------------------------------ Sổ / báo cáo dạng bảng */

/** Một cột của sổ. group: tiêu đề tầng trên (vd "Số phát sinh" trên hai cột Nợ / Có); sum: cột có dòng cộng tự tính. */
export interface LedgerCol<R> { key: string; h: ReactNode; group?: string; w?: number | string; num?: boolean; center?: boolean; v: (r: R, i: number) => ReactNode; sum?: (r: R) => number }

/** Dòng thêm trước / sau bảng (số dư đầu kỳ, cộng phát sinh, số dư cuối kỳ…): nhãn + giá trị theo key cột. */
export interface LedgerExtra { label: ReactNode; cells?: Record<string, ReactNode>; strong?: boolean }

export interface LedgerData<R> {
  title: string;
  /** Mẫu sổ, vd "Mẫu số S03a-DN"; trống thì không in khối mẫu số. */
  form?: string;
  /** Căn cứ ban hành dưới mẫu số; mặc định FORM_NOTE (chế độ kế toán hiện hành); mẫu thuế truyền câu riêng, '' = không in. */
  formNote?: string;
  branchCode?: string;
  from?: string; to?: string;
  /** Dòng kỳ tự ghi thay cho "Từ ngày … đến ngày …" (vd "Tại ngày 31/10/2026"). */
  period?: ReactNode;
  /** Thông tin dưới tiêu đề: tài khoản, đối tượng, chi nhánh đã lọc… */
  info?: Row[];
  cols: LedgerCol<R>[];
  rows: R[];
  before?: LedgerExtra[];
  after?: LedgerExtra[];
  /** Nhãn dòng cộng tự tính từ các cột có sum; false = không có. */
  total?: string | false;
  /** Nhóm dòng: tiêu đề nhóm + dòng cộng nhóm (cột có sum). */
  groupBy?: { key: (r: R) => string; label: (key: string, rows: R[]) => ReactNode; subtotal?: string };
  signs?: Sign[] | false;
  /** In "Sổ này có … trang… / Ngày mở sổ" (các sổ kế toán). */
  bookNote?: boolean;
  note?: ReactNode;
}

export const BOOK_SIGNS: Sign[] = [{ title: 'Người ghi sổ' }, { title: 'Kế toán trưởng' }, { title: 'Giám đốc', note: '(Ký, họ tên, đóng dấu)' }];

/** Sổ / báo cáo dạng bảng nhiều trang (rdlcSoNhatKyChung, rdlcSoQuyTienMat, rdlcSoChiTietTaiKhoan…). */
export function LedgerForm<R>({ d, ctx }: { d: LedgerData<R>; ctx: PrintCtx }) {
  const ov = usePrintOverrides();
  const cols = d.cols;
  // Ô nhãn của dòng thêm / dòng cộng trải từ cột đầu tới trước cột số liệu đầu tiên.
  const span = (cells: Record<string, ReactNode> = {}, sums = false) => {
    const i = cols.findIndex((c) => c.key in cells || (sums && c.sum));
    return i < 0 ? cols.length : Math.max(1, i);
  };
  const extraRow = (x: LedgerExtra, k: string, sums?: R[]) => {
    const cells: Record<string, ReactNode> = { ...(x.cells ?? {}) };
    if (sums) for (const c of cols) if (c.sum && !(c.key in cells)) cells[c.key] = m(sums.reduce((a, r) => a + c.sum!(r), 0));
    const n = span(cells, Boolean(sums));
    return (
      <tr key={k} className={x.strong ? 'sheet-strong' : undefined}>
        <td colSpan={n} className={x.strong ? 'c' : undefined}>{x.label}</td>
        {cols.slice(n).map((c) => <td key={c.key} className={c.num ? 'num' : c.center ? 'c' : undefined}>{cells[c.key] ?? ''}</td>)}
      </tr>
    );
  };
  const body = (rs: R[], start: number) => rs.map((r, i) => <tr key={`r${start + i}`}>{cols.map((c) => <td key={c.key} className={c.num ? 'num' : c.center ? 'c' : undefined}>{c.v(r, start + i)}</td>)}</tr>);
  const rowsOut: ReactNode[] = [];
  (d.before ?? []).forEach((x, i) => rowsOut.push(extraRow(x, `b${i}`)));
  if (d.groupBy) {
    const map = new Map<string, R[]>();
    for (const r of d.rows) { const k = d.groupBy.key(r); map.set(k, [...(map.get(k) ?? []), r]); }
    let n = 0;
    for (const [k, rs] of map) {
      rowsOut.push(<tr key={`g${k}`} className="sheet-group"><td colSpan={cols.length}>{d.groupBy.label(k, rs)}</td></tr>);
      rowsOut.push(...body(rs, n)); n += rs.length;
      if (d.groupBy.subtotal) rowsOut.push(extraRow({ label: d.groupBy.subtotal }, `s${k}`, rs));
    }
  } else rowsOut.push(...body(d.rows, 0));
  if (d.total !== false && cols.some((c) => c.sum)) rowsOut.push(extraRow({ label: d.total ?? 'Tổng cộng', strong: true }, 'tot', d.rows));
  (d.after ?? []).forEach((x, i) => rowsOut.push(extraRow({ strong: true, ...x }, `a${i}`)));

  // Tiêu đề hai tầng: cột cùng group gộp một ô tầng trên; cột không group kéo dài hai tầng.
  const twoRows = cols.some((c) => c.group);
  const top: ReactNode[] = [];
  for (let i = 0; i < cols.length; i++) {
    const c = cols[i]!;
    if (!c.group) { top.push(<th key={c.key} rowSpan={twoRows ? 2 : 1} style={{ width: c.w }}>{c.h}</th>); continue; }
    let j = i; while (j + 1 < cols.length && cols[j + 1]!.group === c.group) j++;
    top.push(<th key={c.key} colSpan={j - i + 1}>{c.group}</th>); i = j;
  }
  const period = d.period ?? (d.from || d.to ? `Từ ngày ${date(d.from)} đến ngày ${date(d.to)}` : '');
  return (
    <div className="sheet-ledger">
      <OrgHead ctx={ctx} branchCode={d.branchCode} form={d.form} formNote={d.formNote} />
      <div className="sheet-title" style={{ margin: '6px 0' }}><h1>{ov.title || d.title}</h1>{period && <div className="sheet-date">{period}</div>}</div>
      {d.info && d.info.length > 0 && <Fields rows={d.info} />}
      <table className="sheet-table compact">
        <thead>
          <tr>{top}</tr>
          {twoRows && <tr>{cols.filter((c) => c.group).map((c) => <th key={c.key} style={{ width: c.w }}>{c.h}</th>)}</tr>}
        </thead>
        <tbody>{rowsOut}</tbody>
      </table>
      {d.note && <div className="sheet-note">{d.note}</div>}
      {d.bookNote && <div className="sheet-note">- Sổ này có .... trang, đánh số từ trang 01 đến trang .... &nbsp; - Ngày mở sổ: ....................</div>}
      {d.signs !== false && <Signs date={true} items={d.signs ?? BOOK_SIGNS} />}
      <Foot ctx={ctx} />
    </div>
  );
}
