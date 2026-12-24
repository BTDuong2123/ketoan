/** Thanh công cụ và phần tiêu đề của lưới. */
import { ArrowDown, ArrowUp, Columns3, FileSpreadsheet, Filter, FilterX } from 'lucide-react';
import { Button } from './ui';
import type { DataGridProps, RowKind, Column } from './data-grid-types';
import { type Saved, isNumeric, headerTitle } from './data-grid-logic';

/** Thanh công cụ của lưới: chọn cột, bỏ lọc, xuất. */
export function DataGridTools<T>({ active, dataRows, p, kindOf, setFilters, setSort, setPicks, setGroups, exportExcel, chooserRef, setChooser, chooser, hiddenSet, toggleCol, setSaved }: {
  active: boolean;
  dataRows: T[];
  p: DataGridProps<T>;
  kindOf: (r: T) => RowKind;
  setFilters: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  setSort: React.Dispatch<React.SetStateAction<{ key: string; dir: 1 | -1; } | null>>;
  setPicks: React.Dispatch<React.SetStateAction<Record<string, Set<string>>>>;
  setGroups: React.Dispatch<React.SetStateAction<string[]>>;
  exportExcel: () => Promise<void>;
  chooserRef: React.RefObject<HTMLDivElement>;
  setChooser: React.Dispatch<React.SetStateAction<boolean>>;
  chooser: boolean;
  hiddenSet: Set<string>;
  toggleCol: (c: Column<T>) => void;
  setSaved: React.Dispatch<React.SetStateAction<Saved>>;
}) {
  return (
    <div className="data-grid-tools">
        <span className="muted">
          {active ? `${dataRows.length.toLocaleString('vi-VN')} / ${p.rows.filter((r) => kindOf(r) === 'data').length.toLocaleString('vi-VN')} dòng` : `${dataRows.length.toLocaleString('vi-VN')} dòng`}
          {p.note ? <> · {p.note}</> : null}
        </span>
        <span className="spacer" />
        {active && <Button variant="ghost" size="sm" onClick={() => { setFilters({}); setSort(null); setPicks({}); setGroups([]); }}><FilterX size={14} /> Bỏ lọc, sắp xếp</Button>}
        {p.onExportAll ? (
          <>
            <Button variant="ghost" size="sm" onClick={() => p.onExportAll?.()} title="Xuất toàn bộ số liệu của kỳ theo các ô lọc phía trên (mọi trang)"><FileSpreadsheet size={14} /> Xuất Excel cả kỳ</Button>
            <Button variant="ghost" size="sm" onClick={() => void exportExcel()} title="Xuất đúng trang đang xem (cột, dòng đang lọc)">Xuất trang này</Button>
          </>
        ) : p.exportRef ? null : (
          <Button variant="ghost" size="sm" onClick={() => void exportExcel()} title="Xuất bảng đang xem ra Excel (đúng cột, dòng đang lọc)"><FileSpreadsheet size={14} /> Xuất Excel</Button>
        )}
        <div className="data-grid-chooser" ref={chooserRef}>
          <Button variant="ghost" size="sm" onClick={() => setChooser((v) => !v)} title="Ẩn / hiện cột"><Columns3 size={14} /> Cột</Button>
          {chooser && (
            <div className="data-grid-chooser-drop">
              {p.columns.map((c) => (
                <label key={c.key} className="checkbox"><input type="checkbox" checked={!hiddenSet.has(c.key)} onChange={() => toggleCol(c)} /> {headerTitle(c)}{c.band ? <span className="muted"> ({c.band})</span> : null}</label>
              ))}
              <Button size="sm" onClick={() => setSaved({ widths: {}, hidden: [] })}>Trả về mặc định</Button>
            </div>
          )}
        </div>
      </div>
  );
}

/** Tiêu đề cột và dòng lọc. */
export function DataGridHead<T>({ bands, bandCells, cols, sort, p, setSort, picks, setPicker, picker, startResize, filters, setFilters }: {
  bands: boolean;
  bandCells: { band?: string; span: number; key: string; }[];
  cols: Column<T>[];
  sort: { key: string; dir: 1 | -1; } | null;
  p: DataGridProps<T>;
  setSort: React.Dispatch<React.SetStateAction<{ key: string; dir: 1 | -1; } | null>>;
  picks: Record<string, Set<string>>;
  setPicker: React.Dispatch<React.SetStateAction<{ key: string; x: number; y: number; } | null>>;
  picker: { key: string; x: number; y: number; } | null;
  startResize: (key: string, e: React.MouseEvent<HTMLSpanElement>) => void;
  filters: Record<string, string>;
  setFilters: React.Dispatch<React.SetStateAction<Record<string, string>>>;
}) {
  return (
    <thead>
            {bands && (
              <tr className="data-grid-bands">
                {bandCells.map((b) => (b.band ? <th key={b.key} colSpan={b.span} className="band">{b.band}</th> : <th key={b.key} className="band empty" />))}
              </tr>
            )}
            <tr>
              {cols.map((c) => {
                const s = sort?.key === c.key ? sort.dir : 0;
                return (
                  <th
                    key={c.key}
                    draggable={p.groupable && !c.noFilter}
                    onDragStart={(e) => { e.dataTransfer.setData('text/dgrid-col', c.key); e.dataTransfer.effectAllowed = 'copy'; }}
                    className={`${isNumeric(c.type) ? 'num' : ''} ${c.type === 'check' ? 'center' : ''} ${c.noSort ? '' : 'sortable'} ${c.className ?? ''}`}
                    onClick={() => !c.noSort && setSort(s === 0 ? { key: c.key, dir: 1 } : s === 1 ? { key: c.key, dir: -1 } : null)}
                    title={c.noSort ? undefined : 'Bấm để sắp xếp'}
                  >
                    {c.header}
                    {s === 1 && <ArrowUp size={12} className="sort-ico" />}
                    {s === -1 && <ArrowDown size={12} className="sort-ico" />}
                    {!c.noFilter && (
                      <button
                        className={`data-grid-funnel ${picks[c.key] ? 'on' : ''}`}
                        title="Lọc nhanh theo giá trị"
                        onClick={(e) => { e.stopPropagation(); const b = (e.currentTarget as HTMLElement).getBoundingClientRect(); setPicker(picker?.key === c.key ? null : { key: c.key, x: Math.min(b.left, window.innerWidth - 300), y: b.bottom + 4 }); }}
                      >
                        <Filter size={11} />
                      </button>
                    )}
                    <span className="data-grid-resize" onMouseDown={(e) => startResize(c.key, e)} onClick={(e) => e.stopPropagation()} />
                  </th>
                );
              })}
            </tr>
            {!p.compact && <tr className="data-grid-filter">
              {cols.map((c) => (
                <th key={c.key}>
                  {!c.noFilter && (
                    <input
                      size={1}
                      value={filters[c.key] ?? ''}
                      onChange={(e) => setFilters((f) => ({ ...f, [c.key]: e.target.value }))}
                      placeholder={isNumeric(c.type) ? '>, <, =…' : '🔍'}
                      className={isNumeric(c.type) ? 'num' : ''}
                    />
                  )}
                </th>
              ))}
            </tr>}
          </thead>
  );
}
