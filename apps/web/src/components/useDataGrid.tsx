/** Trạng thái của lưới (hook). */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { date as fmtDate } from '@/lib/format';
import { Money } from './ui';
import type { DataGridProps, RowKind, Column } from './data-grid-types';
import { type Saved, loadSaved, matcher, valueOf, textOf, compare, isNumeric, headerTitle, qtyFmt } from './data-grid-logic';

type Display<T> = { kind: 'g'; key: string; label: ReactNode; count: number; level: number; open: boolean } | { kind: 'r'; r: T; i: number; level: number };

/* ------------------------------------------------------------------ tiện ích */

/** Từ số dòng này trở lên thì chỉ vẽ phần đang thấy. */
const VIRTUAL_FROM = 400;

/** Số dòng vẽ thêm trên / dưới phần đang thấy. */
const OVERSCAN = 30;

/** Bề ngang in được của A4 ngang (px) và mức thu nhỏ tối đa khi in bảng nhiều cột. */
const PRINT_WIDTH = 1040;
const PRINT_MIN_ZOOM = 0.5;
/** Chữ khi in (10,5px) nhỏ hơn trên màn hình (13px) nên cột cũng cần ít chỗ hơn chừng ấy. */
const PRINT_FONT_RATIO = 10.5 / 13;

/* ------------------------------------------------------------------ bảng */

/** Trạng thái của lưới: cột đang hiện, bề rộng, lọc, sắp xếp, nhóm, cuộn ảo; tính sẵn các dòng cần vẽ. */
export function useDataGrid<T>(p: DataGridProps<T>) {
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);
  const [saved, setSaved] = useState<Saved>(() => loadSaved(p.storageKey));
  const [selected, setSelected] = useState<string | null>(null);
  const [chooser, setChooser] = useState(false);
  const chooserRef = useRef<HTMLDivElement>(null);
  /** Lọc nhanh theo giá trị: cột → tập chữ được giữ lại. */
  const [picks, setPicks] = useState<Record<string, Set<string>>>({});
  const [picker, setPicker] = useState<{ key: string; x: number; y: number } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const [groups, setGroups] = useState<string[]>([]);
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const [dropping, setDropping] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [fitHeight, setFitHeight] = useState<number | null>(null);
  const [scroll, setScroll] = useState({ top: 0, height: 800 });
  const [rowH, setRowH] = useState(33);
  const prevRowH = useRef(0);
  // Khi in thì vẽ đủ mọi dòng. Phải flushSync: trình duyệt chụp trang ngay sau beforeprint, vẽ trễ là bản in có trang trắng.
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    const on = () => {
      // Bảng ở thẻ đang ẩn, hoặc đang in tờ chứng từ riêng: không có trong bản in, khỏi vẽ hết.
      if (!wrapRef.current?.offsetParent || document.body.classList.contains('printing-doc')) return;
      flushSync(() => setPrinting(true));
    };
    const off = () => setPrinting(false);
    window.addEventListener('beforeprint', on);
    window.addEventListener('afterprint', off);
    return () => { window.removeEventListener('beforeprint', on); window.removeEventListener('afterprint', off); };
  }, []);

  // Chiều cao vùng bảng = phần còn lại của khung thẻ (trừ các thứ nằm sau bảng như phân trang), để thanh cuộn ngang
  // và dòng tổng luôn thấy trên màn hình. Truyền maxHeight thì dùng giá trị đó.
  useLayoutEffect(() => {
    if (p.maxHeight) return;
    const fit = () => {
      const wrap = wrapRef.current;
      const root = rootRef.current;
      if (!wrap || !root || wrap.offsetParent === null) return;
      const panel = root.closest('.ws-panel') as HTMLElement | null;
      const bottom = panel && getComputedStyle(panel).overflowY === 'auto' ? panel.getBoundingClientRect().bottom : window.innerHeight;
      const top = wrap.getBoundingClientRect().top + (panel?.scrollTop ?? 0);
      // Phần sau bảng trong cùng thẻ: phân trang, ghi chú… cộng lề dưới.
      let after = 18;
      for (let el: Element | null = root.nextElementSibling; el; el = el.nextElementSibling) after += (el as HTMLElement).offsetHeight;
      const card = root.closest('.card');
      if (card) for (let el: Element | null = card.nextElementSibling; el; el = el.nextElementSibling) if (!(el as HTMLElement).classList.contains('modal-mask')) after += (el as HTMLElement).offsetHeight;
      const h = Math.max(240, Math.floor(bottom - top - after));
      setFitHeight((old) => (old === h ? old : h));
    };
    fit();
    const ro = new ResizeObserver(fit);
    if (rootRef.current?.parentElement) ro.observe(rootRef.current.parentElement);
    window.addEventListener('resize', fit);
    return () => { ro.disconnect(); window.removeEventListener('resize', fit); };
  }, [p.maxHeight]);

  useEffect(() => {
    if (!p.storageKey) return;
    try { localStorage.setItem(`ketoan.grid.${p.storageKey}`, JSON.stringify(saved)); } catch { /* bỏ qua */ }
  }, [saved, p.storageKey]);
  useEffect(() => {
    if (!chooser) return;
    const close = (e: MouseEvent) => { if (chooserRef.current && !chooserRef.current.contains(e.target as Node)) setChooser(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [chooser]);

  const hiddenSet = new Set([...saved.hidden, ...p.columns.filter((c) => c.hidden && !saved.hidden.includes(`!${c.key}`)).map((c) => c.key)]);
  const cols = p.columns.filter((c) => !hiddenSet.has(c.key));
  const kindOf = (r: T): RowKind => p.rowKind?.(r) ?? 'data';
  const active = Object.values(filters).some((v) => v.trim()) || sort !== null || Object.keys(picks).length > 0 || groups.length > 0;

  const view = useMemo(() => {
    const tests = p.columns.filter((c) => filters[c.key]?.trim()).map((c) => ({ c, ok: matcher(filters[c.key]!, c.type) }));
    let list = p.rows.map((r, i) => ({ r, i }));
    if (active) list = list.filter(({ r }) => kindOf(r) === 'data');
    if (tests.length) list = list.filter(({ r }) => tests.every(({ c, ok }) => ok(valueOf(c, r))));
    const pickCols = p.columns.filter((c) => picks[c.key]);
    if (pickCols.length) list = list.filter(({ r }) => pickCols.every((c) => picks[c.key]!.has(textOf(c, r))));
    if (sort) {
      const c = p.columns.find((x) => x.key === sort.key);
      if (c) list = [...list].sort((a, b) => sort.dir * compare(valueOf(c, a.r), valueOf(c, b.r), isNumeric(c.type)));
    }
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.rows, p.columns, filters, sort, active, picks]);

  const dataRows = view.filter(({ r }) => kindOf(r) === 'data').map(({ r }) => r);

  // Nhóm theo cột: dòng tiêu đề nhóm (bấm để thu / mở) rồi các dòng của nhóm.
  const display = useMemo<Display<T>[]>(() => {
    const gcols = groups.map((k) => p.columns.find((c) => c.key === k)).filter((c): c is Column<T> => Boolean(c));
    if (!gcols.length) return view.map(({ r, i }) => ({ kind: 'r' as const, r, i, level: 0 }));
    const out: Display<T>[] = [];
    const walk = (list: { r: T; i: number }[], level: number, path: string) => {
      const c = gcols[level]!;
      const buckets = new Map<string, { r: T; i: number }[]>();
      for (const x of list) { const t = textOf(c, x.r); if (!buckets.has(t)) buckets.set(t, []); buckets.get(t)!.push(x); }
      const keys = [...buckets.keys()].sort((a, b) => (sort?.key === c.key ? sort.dir : 1) * a.localeCompare(b, 'vi', { numeric: true }));
      for (const k of keys) {
        const items = buckets.get(k)!;
        const key = `${path}|${k}`;
        const open = !closed.has(key);
        out.push({ kind: 'g', key, level, open, count: items.length, label: <><b>{headerTitle(c)}:</b> {k || '(Trống)'}</> });
        if (!open) continue;
        if (level + 1 < gcols.length) walk(items, level + 1, key);
        else for (const x of items) out.push({ kind: 'r', r: x.r, i: x.i, level: level + 1 });
      }
    };
    walk(view, 0, '');
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, groups, closed, p.columns, sort]);

  // Chỉ vẽ các dòng đang thấy khi bảng dài.
  const virtual = display.length > VIRTUAL_FROM && !printing;
  const winStart = virtual ? Math.max(0, Math.floor(scroll.top / rowH) - OVERSCAN) : 0;
  const winEnd = virtual ? Math.min(display.length, Math.ceil((scroll.top + scroll.height) / rowH) + OVERSCAN) : display.length;
  const shownRows = virtual ? display.slice(winStart, winEnd) : display;
  useLayoutEffect(() => {
    if (!virtual) return;
    // Chiều cao dòng = TRUNG BÌNH các dòng đang vẽ (dòng tiêu đề nhóm, dòng có ô nhập cao thấp khác nhau). Không nhận lại giá trị
    // vừa bỏ (đo A → B → A…): tránh vẽ lại không dừng làm trắng trang khi lăn bảng dài có dòng cao thấp khác nhau.
    const trs = [...(wrapRef.current?.querySelectorAll<HTMLElement>('tbody tr.data-grid-row') ?? [])];
    const h = trs.length ? Math.round((trs.reduce((t, tr) => t + tr.getBoundingClientRect().height, 0) / trs.length) * 2) / 2 : 0;
    if (h && Math.abs(h - rowH) > 1 && Math.abs(h - prevRowH.current) > 1) { prevRowH.current = rowH; setRowH(h); }
    const w = wrapRef.current;
    if (w && w.clientHeight && Math.abs(w.clientHeight - scroll.height) > 1) setScroll({ top: w.scrollTop, height: w.clientHeight });
  });
  // Bề rộng cột: trên màn hình theo px; khi in theo % và thu nhỏ cả bảng cho vừa khổ giấy, không cột nào bị cắt.
  const widthOf = (c: Column<T>) => saved.widths[c.key] ?? c.width ?? (isNumeric(c.type) ? 110 : 140);
  const resized = Object.keys(saved.widths).length > 0;
  const totalWidth = cols.reduce((sum, c) => sum + widthOf(c), 0);
  const tableStyle: CSSProperties | undefined = printing
    ? { zoom: Math.max(PRINT_MIN_ZOOM, Math.min(1, PRINT_WIDTH / (totalWidth * PRINT_FONT_RATIO))) }
    : resized ? { tableLayout: 'fixed', width: totalWidth, minWidth: 0 } : undefined;
  const colWidth = (c: Column<T>) => (printing ? `${(widthOf(c) / totalWidth) * 100}%` : virtual || resized ? widthOf(c) : c.width);

  const showFooter = p.footerLabel !== false && cols.some((c) => c.sum || c.footer !== undefined || c.footerValue);

  const cell = (c: Column<T>, r: T): ReactNode => {
    if (c.render) return c.render(r);
    const v = valueOf(c, r);
    switch (c.type) {
      case 'money': return <Money value={Number(v ?? 0)} blankZero={!c.showZero} bold={typeof c.bold === 'function' ? c.bold(r) : c.bold} />;
      case 'number': return v === null || v === undefined || (v === 0 && !c.showZero) ? '' : Number(v).toLocaleString('vi-VN');
      case 'qty': return v || (v === 0 && c.showZero) ? qtyFmt.format(Number(v)) : '';
      case 'date': return fmtDate(v === null || v === undefined ? '' : String(v));
      case 'check': return <input type="checkbox" className="data-grid-check" checked={Boolean(v)} readOnly tabIndex={-1} />;
      default: return v === null || v === undefined ? '' : String(v);
    }
  };
  const footerCell = (c: Column<T>): ReactNode => {
    if (c.footerValue) return <Money value={c.footerValue(dataRows)} />;
    if (c.footer !== undefined) return typeof c.footer === 'function' ? (c.footer as (rows: T[]) => ReactNode)(dataRows) : c.footer;
    if (!c.sum) return null;
    const total = dataRows.reduce((s, r) => s + Math.round(Number(valueOf(c, r) ?? 0) * 100), 0) / 100;
    return c.type === 'qty' ? qtyFmt.format(total) : <Money value={total} />;
  };
  const tdClass = (c: Column<T>) => [isNumeric(c.type) ? 'num' : '', c.type === 'code' ? 'mono' : '', c.type === 'check' ? 'center' : '', c.className ?? ''].join(' ').trim();

  // Kéo giãn cột.
  const startResize = (key: string, e: React.MouseEvent<HTMLSpanElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const th = (e.target as HTMLElement).parentElement!;
    const startX = e.clientX;
    const startW = th.getBoundingClientRect().width;
    const move = (ev: MouseEvent) => setSaved((s) => ({ ...s, widths: { ...s.widths, [key]: Math.max(32, Math.round(startW + ev.clientX - startX)) } }));
    const up = () => { document.removeEventListener('mousemove', move); document.removeEventListener('mouseup', up); };
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
  };
  const toggleCol = (c: Column<T>) => setSaved((s) => {
    const visible = !hiddenSet.has(c.key);
    let hidden = s.hidden.filter((k) => k !== c.key && k !== `!${c.key}`);
    if (visible) hidden = [...hidden, c.key];
    else if (c.hidden) hidden = [...hidden, `!${c.key}`];
    return { ...s, hidden };
  });

  // Tiêu đề hai tầng.
  const bands = cols.some((c) => c.band);
  const bandCells: { band?: string; span: number; key: string }[] = [];
  if (bands) for (const c of cols) {
    const last = bandCells[bandCells.length - 1];
    if (last && c.band && last.band === c.band) last.span += 1;
    else bandCells.push({ band: c.band, span: 1, key: c.key });
  }

  // Xuất Excel đúng những gì đang thấy: cột đang hiện, dòng sau lọc / sắp xếp, dòng tổng.
  const exportExcel = async () => {
    const XLSX = await import('xlsx');
    const head = cols.map((c) => (c.band ? `${c.band} - ${headerTitle(c)}` : headerTitle(c)));
    const cellValue = (c: Column<T>, r: T): string | number => {
      const v = valueOf(c, r);
      if (v === null || v === undefined) return '';
      if (isNumeric(c.type)) return Number(v);
      if (c.type === 'check') return v ? 'x' : '';
      if (c.type === 'date') return fmtDate(String(v));
      return String(v);
    };
    const aoa: (string | number)[][] = [];
    // Dòng đầu tệp: tiêu đề báo cáo (lấy theo tên màn đang mở nếu không truyền riêng).
    const title = p.exportTitle ?? rootRef.current?.closest('.ws-panel, .page')?.querySelector('.page-title h1')?.textContent ?? '';
    if (title) aoa.push([title], []);
    aoa.push(head);
    for (const { r } of view) aoa.push(cols.map((c) => cellValue(c, r)));
    if (showFooter) {
      aoa.push(cols.map((c, i) => {
        if (c.footerValue) return c.footerValue(dataRows);
        if (c.sum) return dataRows.reduce((t, r) => t + Math.round(Number(valueOf(c, r) ?? 0) * 100), 0) / 100;
        if (typeof c.footer === 'string' || typeof c.footer === 'number') return c.footer;
        return i === 0 ? `${p.footerLabel ?? 'Tổng cộng'}` : '';
      }));
    }
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = cols.map((c) => ({ wch: Math.min(60, Math.max(8, Math.round(widthOf(c) / 7))) }));
    // Định dạng số kiểu Việt Nam cho cột tiền, số lượng.
    const start = title ? 3 : 1;
    cols.forEach((c, ci) => {
      if (!isNumeric(c.type)) return;
      for (let ri = start; ri < aoa.length; ri++) {
        const ref = XLSX.utils.encode_cell({ r: ri, c: ci });
        if (ws[ref] && typeof ws[ref].v === 'number') ws[ref].z = c.type === 'qty' ? '#,##0.###' : '#,##0';
      }
    });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Bang');
    const stamp = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(wb, `${p.exportName ?? p.storageKey ?? 'table'}-${stamp}.xlsx`);
  };

  if (p.exportRef) p.exportRef.current = () => void exportExcel();
  if (p.viewRef) p.viewRef.current = dataRows;

  // Danh sách giá trị của cột đang mở lọc nhanh (tính trên các dòng dữ liệu, bỏ qua lọc của chính cột đó).
  const pickerCol = picker ? p.columns.find((c) => c.key === picker.key) : undefined;
  return {
    rootRef, active, dataRows, kindOf, setFilters, setSort, setPicks, setGroups, exportExcel, chooserRef, setChooser,
    chooser, hiddenSet, toggleCol, setSaved, dropping, setDropping, groups, setClosed, display, wrapRef, virtual, setScroll,
    fitHeight, cols, bands, bandCells, sort, picks, setPicker, picker, startResize, filters, tdClass, winStart, rowH,
    shownRows, selected, setSelected, cell, winEnd, showFooter, footerCell, pickerCol, tableStyle, colWidth,
  };
}
