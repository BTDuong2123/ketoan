/**
 * Bảng lưới dùng chung cho mọi danh sách, sổ, báo cáo (kiểu bảng kế toán quen dùng / Excel):
 *
 *  - Hàng LỌC ngay dưới tiêu đề: gõ vào ô của cột nào thì lọc theo cột đó (không phân biệt dấu, hoa thường).
 *      Cột số: gõ `>1000`, `<0`, `>=5`, `=0`, `100..500` (khoảng), hoặc gõ số để tìm theo chữ số.
 *  - Bấm TIÊU ĐỀ cột để sắp xếp tăng → giảm → bỏ sắp xếp.
 *  - KÉO mép phải tiêu đề để giãn / thu cột; chọn ẩn / hiện cột ở nút "Cột". Bảng nhớ lại cho lần sau.
 *  - Tiêu đề và dòng TỔNG luôn hiện (dính trên / dưới); bảng rộng có thanh cuộn ngang ở đáy bảng.
 *  - Dòng tổng tự cộng lại theo các dòng ĐANG HIỆN (sau khi lọc).
 *  - Bấm một dòng: dòng được tô đậm (dòng đang chọn) và gọi onRowClick.
 *  - Nút phễu ở mỗi tiêu đề: LỌC NHANH theo danh sách giá trị của cột (tích chọn, có ô tìm) như AutoFilter của Excel.
 *  - Nút "Xuất Excel": xuất đúng những gì đang thấy (cột đang hiện, dòng đã lọc, thứ tự đã sắp) ra tệp .xlsx.
 *
 *  - NHÓM theo cột (bật groupable): kéo tiêu đề cột vào ô "Kéo một cột vào đây để nhóm theo cột đó"; kéo nhiều cột = nhóm nhiều cấp.
 *  - Cột ô tích (type 'check'): lọc gõ "x" / "có" (đang tích) hoặc "0" / "không".
 *  - Không phân trang: bảng nhận toàn bộ dòng; nhiều dòng (trên VIRTUAL_FROM) thì chỉ vẽ các dòng đang thấy trong vùng cuộn,
 *    lọc / sắp xếp / cộng tổng / xuất Excel vẫn tính trên toàn bộ.
 *
 * Dòng đặc biệt (tiêu đề nhóm, dòng cộng nhóm) khai qua rowKind: khi đang lọc hoặc sắp xếp, các dòng này
 * được ẩn để bảng thành danh sách phẳng.
 */
import { createPortal } from 'react-dom';
import { ChevronDown, ChevronRight, X } from 'lucide-react';
import { Button } from './ui';
import type { DataGridProps } from './data-grid-types';
import { textOf, isNumeric, headerTitle } from './data-grid-logic';
import { ValuePicker } from './DataGridValuePicker';
import { useDataGrid } from './useDataGrid';
import { DataGridTools, DataGridHead } from './DataGridParts';

export { type ColType, type Column, type RowKind, type DataGridProps } from './data-grid-types';

export function DataGrid<T>(p: DataGridProps<T>) {
  const {
    rootRef, active, dataRows, kindOf, setFilters, setSort, setPicks, setGroups, exportExcel, chooserRef, setChooser,
    chooser, hiddenSet, toggleCol, setSaved, dropping, setDropping, groups, setClosed, display, wrapRef, virtual, setScroll,
    fitHeight, saved, cols, bands, bandCells, sort, picks, setPicker, picker, startResize, filters, tdClass, winStart, rowH,
    shownRows, selected, setSelected, cell, winEnd, showFooter, footerCell, pickerCol,
  } = useDataGrid(p);

  return (
    <div className={`dgrid ${p.compact ? 'compact' : ''}`} ref={rootRef}>
      {!p.compact && <DataGridTools active={active} dataRows={dataRows} p={p} kindOf={kindOf} setFilters={setFilters} setSort={setSort} setPicks={setPicks} setGroups={setGroups} exportExcel={exportExcel} chooserRef={chooserRef} setChooser={setChooser} chooser={chooser} hiddenSet={hiddenSet} toggleCol={toggleCol} setSaved={setSaved} />}
      {p.groupable && (
        <div
          className={`dgrid-groupby ${dropping ? 'over' : ''}`}
          onDragOver={(e) => { if (e.dataTransfer.types.includes('text/dgrid-col')) { e.preventDefault(); setDropping(true); } }}
          onDragLeave={() => setDropping(false)}
          onDrop={(e) => { e.preventDefault(); setDropping(false); const k = e.dataTransfer.getData('text/dgrid-col'); if (k && !groups.includes(k)) setGroups((g) => [...g, k]); }}
        >
          {groups.length === 0 ? <span className="muted">Kéo một cột vào đây để nhóm theo cột đó</span> : groups.map((k, gi) => {
            const c = p.columns.find((x) => x.key === k);
            return (
              <span key={k} className="dgrid-chip">
                {gi > 0 && <span className="muted">›</span>}{c ? headerTitle(c) : k}
                <button title="Bỏ nhóm theo cột này" onClick={() => setGroups((g) => g.filter((x) => x !== k))}><X size={11} /></button>
              </span>
            );
          })}
          {groups.length > 0 && (
            <>
              <span className="spacer" />
              <Button variant="ghost" size="sm" onClick={() => setClosed(new Set())}>Mở hết</Button>
              <Button variant="ghost" size="sm" onClick={() => setClosed(new Set(display.flatMap((d) => (d.kind === 'g' && d.level === 0 ? [d.key] : []))))}>Thu hết</Button>
            </>
          )}
        </div>
      )}
      <div
        className="table-wrap dgrid-wrap"
        ref={wrapRef}
        onScroll={virtual ? (e) => { const t = e.currentTarget; setScroll({ top: t.scrollTop, height: t.clientHeight }); } : undefined}
        style={p.maxHeight ? { maxHeight: p.maxHeight } : fitHeight ? { maxHeight: fitHeight } : undefined}>
        {/* Đã kéo giãn cột: bố cục cố định theo độ rộng từng cột → thu hẹp được tới ~1 cm (chữ dài tự "…"), như Excel. */}
        <table className="grid dgrid-table" style={Object.keys(saved.widths).length ? { tableLayout: 'fixed', width: cols.reduce((sum, c) => sum + (saved.widths[c.key] ?? c.width ?? (isNumeric(c.type) ? 110 : 140)), 0), minWidth: 0 } : undefined}>
          <colgroup>{cols.map((c) => <col key={c.key} style={{ width: saved.widths[c.key] ?? c.width ?? (virtual || Object.keys(saved.widths).length ? (isNumeric(c.type) ? 110 : 140) : undefined) }} />)}</colgroup>
          <DataGridHead bands={bands} bandCells={bandCells} cols={cols} sort={sort} p={p} setSort={setSort} picks={picks} setPicker={setPicker} picker={picker} startResize={startResize} filters={filters} setFilters={setFilters} />
          <tbody>
            {!active && p.topRows?.map((t) => (
              <tr key={t.key} className={t.className ?? 'group-row'}>
                {cols.map((c, i) => <td key={c.key} className={tdClass(c)}>{i === 0 && t.label !== undefined ? t.label : t.cells[c.key] ?? null}</td>)}
              </tr>
            ))}
            {display.length === 0 && <tr><td colSpan={cols.length} className="muted" style={{ textAlign: 'center', padding: 20 }}>{p.emptyText ?? 'Không tìm thấy bản ghi nào thỏa mãn điều kiện'}</td></tr>}
            {virtual && winStart > 0 && <tr className="dgrid-spacer" style={{ height: winStart * rowH }}><td colSpan={cols.length} /></tr>}
            {shownRows.map((d) => {
              if (d.kind === 'g') {
                return (
                  <tr key={`g${d.key}`} className="dgrid-grouprow" onClick={() => setClosed((s) => { const n = new Set(s); if (n.has(d.key)) n.delete(d.key); else n.add(d.key); return n; })}>
                    <td colSpan={cols.length} style={{ paddingLeft: 8 + d.level * 18 }}>
                      {d.open ? <ChevronDown size={13} /> : <ChevronRight size={13} />} {d.label} <span className="muted">({d.count.toLocaleString('vi-VN')})</span>
                    </td>
                  </tr>
                );
              }
              const { r, i } = d;
              const k = p.rowKey(r, i);
              const kind = kindOf(r);
              const cls = [
                p.onRowClick && kind === 'data' ? 'clickable' : '',
                kind === 'group' ? 'group-row' : kind === 'subtotal' ? 'bold' : '',
                selected === k ? 'selected' : '',
                p.rowClassName?.(r) ?? '',
              ].join(' ').trim();
              return (
                <tr
                  key={k}
                  className={`dgrid-row ${cls}`}
                  onClick={() => { setSelected(k); p.onSelect?.(kind === 'data' ? r : null); if (kind === 'data') p.onRowClick?.(r); }}
                  onDoubleClick={() => { if (kind === 'data') p.onRowDoubleClick?.(r); }}
                >
                  {kind === 'group' && p.groupLabel ? <td colSpan={cols.length}>{p.groupLabel(r)}</td> : cols.map((c) => <td key={c.key} className={tdClass(c)} style={(typeof c.bold === 'function' ? c.bold(r) : c.bold) ? { fontWeight: 700 } : undefined}>{cell(c, r)}</td>)}
                </tr>
              );
            })}
            {virtual && winEnd < display.length && <tr className="dgrid-spacer" style={{ height: (display.length - winEnd) * rowH }}><td colSpan={cols.length} /></tr>}
          </tbody>
          {(showFooter || (p.bottomRows?.length && !active)) && (
            <tfoot>
              {showFooter && (
                <tr>
                  {cols.map((c, i) => <td key={c.key} className={tdClass(c)}>{i === 0 && c.footer === undefined && !c.sum && !c.footerValue ? `${p.footerLabel ?? 'Tổng cộng'}${active ? ' (đang lọc)' : ''}` : footerCell(c)}</td>)}
                </tr>
              )}
              {!active && p.bottomRows?.map((t) => (
                <tr key={t.key}>
                  {cols.map((c, i) => <td key={c.key} className={tdClass(c)}>{i === 0 && t.label !== undefined ? t.label : t.cells[c.key] ?? null}</td>)}
                </tr>
              ))}
            </tfoot>
          )}
        </table>
      </div>
      {picker && pickerCol && createPortal(
        <ValuePicker
          x={picker.x}
          y={picker.y}
          values={(() => {
            const counts = new Map<string, number>();
            for (const r of p.rows) if (kindOf(r) === 'data') { const t = textOf(pickerCol, r); counts.set(t, (counts.get(t) ?? 0) + 1); }
            return [...counts.entries()].sort((a, b) => (isNumeric(pickerCol.type) ? Number(a[0].replace(/\./g, '').replace(',', '.')) - Number(b[0].replace(/\./g, '').replace(',', '.')) : a[0].localeCompare(b[0], 'vi', { numeric: true })));
          })()}
          selected={picks[pickerCol.key]}
          onApply={(sel) => { setPicks((x) => { const n = { ...x }; if (sel) n[pickerCol.key] = sel; else delete n[pickerCol.key]; return n; }); setPicker(null); }}
          onClose={() => setPicker(null)}
        />,
        document.body,
      )}
    </div>
  );
}
