/**
 * Bố cục màn sổ / báo cáo như phần mềm kế toán để bàn: bảng lọc dọc bên trái, lưới bên phải.
 *   ReportSideLayout  khung hai cột (bảng lọc | nội dung); kéo thanh giữa để đổi bề rộng bảng lọc (nhớ theo máy).
 *                     Bảng lọc luôn vừa chiều cao màn hình: danh sách chi nhánh co lại, nút Tìm kiếm / Xuất / In luôn thấy.
 *   SideField         một ô lọc: nhãn bên trái, ô nhập bên phải
 *   BranchCheckList   danh sách chi nhánh (mã, tên) có ô "Chọn" (tích để xem; tích hết = tất cả)
 *   SideActions       nút Tìm kiếm / Xuất / In ở cuối bảng lọc
 * Dùng chung cho Sổ nhật ký chung, Sổ cái, Sổ chi tiết tài khoản… để các màn cùng một kiểu.
 */
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { FileSpreadsheet, Printer, Search } from 'lucide-react';
import { FilterPanelCtx, type FilterPanelContext } from './filterPanel';
import { Button } from '@/components/ui';

export { BRANCH_NONE, branchesPicked, BranchCheckList, PanelBranchList } from './BranchCheckList';
export { WarehouseCheckList } from './WarehouseCheckList';

/**
 * Bề rộng bảng lọc (nhớ theo máy): mặc định 240px để nhường chỗ cho bảng số liệu; kéo rộng tới 600px,
 * kéo hẹp dưới 120px thì thu gọn hẳn (0). Nút trên thanh kéo thu gọn / mở lại; bấm đúp thanh kéo cũng vậy.
 */
const WIDTH_KEY = 'ketoan.rp.w';

const DEFAULT_W = 240;
const MIN_W = 160;

const readWidth = () => {
  try { const v = localStorage.getItem(WIDTH_KEY); const w = Number(v); return v !== null && (w === 0 || (w >= MIN_W && w <= 600)) ? w : DEFAULT_W; } catch { return DEFAULT_W; }
};

const saveWidth = (w: number) => { try { localStorage.setItem(WIDTH_KEY, String(w)); } catch { /* bỏ qua */ } };

export function ReportSideLayout({ panel, children }: { panel: ReactNode; children: ReactNode }) {
  const [width, setWidth] = useState(readWidth);
  const lastOpen = useRef(width || DEFAULT_W);
  const [maxH, setMaxH] = useState<number | undefined>();
  // Màn hẹp: bảng lọc xếp trên nội dung, bấm "Bộ lọc" để thu gọn / mở.
  const [mOpen, setMOpen] = useState(true);
  const panelRef = useRef<HTMLElement>(null);
  const collapsed = width === 0;
  const toggle = () => {
    const w = collapsed ? lastOpen.current || DEFAULT_W : 0;
    if (!collapsed) lastOpen.current = width;
    setWidth(w);
    saveWidth(w);
  };

  // Chiều cao bảng lọc = từ mép trên của nó tới đáy cửa sổ.
  // Tính lại mỗi lần vẽ (thẻ số tổng hiện ra sau làm bảng tụt xuống), khi đổi cỡ cửa sổ và khi cuộn (bảng dính đầu trang).
  // Đo theo khung hai cột và vùng cuộn, không đo chính bảng lọc: cuộn tới đáy, bảng dính bị đẩy lên theo chiều cao của nó,
  // đo nó thì chiều cao lại tăng, lặp mãi (trang trắng).
  const measure = () => {
    const el = panelRef.current;
    const box = el?.parentElement;
    if (!el || !box) return undefined;
    const scroller = el.closest('.ws-panel');
    const top = Math.max(box.getBoundingClientRect().top, (scroller ? scroller.getBoundingClientRect().top : 0) + 8);
    // Trừ lề dưới của vùng cuộn, không thì trang thừa vài điểm ảnh và hiện thanh cuộn.
    const bottom = scroller ? scroller.getBoundingClientRect().bottom - parseFloat(getComputedStyle(scroller).paddingBottom) : window.innerHeight - 12;
    return Math.max(320, Math.floor(bottom - top));
  };
  const fitRef = useRef(() => {});
  fitRef.current = () => { const h = measure(); if (h !== undefined) setMaxH((old) => (old !== undefined && Math.abs(old - h) < 2 ? old : h)); };
  useLayoutEffect(() => { fitRef.current(); });
  useLayoutEffect(() => {
    const fit = () => fitRef.current();
    window.addEventListener('resize', fit);
    window.addEventListener('scroll', fit, true);
    return () => { window.removeEventListener('resize', fit); window.removeEventListener('scroll', fit, true); };
  }, []);

  const startDrag = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    const x0 = e.clientX;
    const w0 = width;
    let w = w0;
    const move = (ev: MouseEvent) => {
      const raw = w0 + ev.clientX - x0;
      w = raw < 120 ? 0 : Math.min(600, Math.max(MIN_W, raw));
      setWidth(w);
    };
    const up = () => {
      document.removeEventListener('mousemove', move);
      document.removeEventListener('mouseup', up);
      document.body.style.cursor = '';
      if (w) lastOpen.current = w;
      saveWidth(w);
    };
    document.body.style.cursor = 'col-resize';
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
  };

  return (
    <div className={`report-layout${collapsed ? ' collapsed' : ''}${mOpen ? '' : ' m-closed'}`} style={{ gridTemplateColumns: `${width}px 12px minmax(0, 1fr)` }}>
      <button type="button" className="report-mtoggle" onClick={() => setMOpen((x) => !x)}>{mOpen ? '▾' : '▸'} Bộ lọc</button>
      <aside className="report-panel" ref={panelRef} style={{ height: maxH }}>{panel}</aside>
      <div className="report-split" onMouseDown={startDrag} onDoubleClick={toggle} title="Kéo để đổi bề rộng bảng lọc; kéo hết sang trái hoặc bấm nút để thu gọn">
        <button type="button" className="report-toggle" onClick={toggle} title={collapsed ? 'Mở bảng lọc' : 'Thu gọn bảng lọc'}>{collapsed ? '›' : '‹'}</button>
      </div>
      <div className="report-main">{children}</div>
    </div>
  );
}

export function SideField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="report-field">
      <span>{label}</span>
      {children}
    </label>
  );
}

/** print: nút In có chọn mẫu (PrintButton) của màn; không truyền thì In là in nguyên màn hình. */
export function SideActions({ onSearch, onExport, busy, print }: { onSearch: () => void; onExport?: () => void; busy?: boolean; print?: ReactNode }) {
  const qc = useQueryClient();
  // Tìm kiếm luôn lấy số liệu MỚI từ máy chủ (chứng từ đẩy vào tức thời), kể cả khi điều kiện lọc không đổi.
  const search = () => { onSearch(); void qc.invalidateQueries({ type: 'active' }); };
  return (
    <div className="report-actions">
      <Button type="button" variant="primary" onClick={search} disabled={busy}><Search size={14} /> Tìm kiếm</Button>
      <div className="report-actions-row">
        <Button type="button" onClick={onExport} disabled={!onExport}><FileSpreadsheet size={14} /> Xuất</Button>
        {print ?? <Button type="button" onClick={() => window.print()}><Printer size={14} /> In</Button>}
      </div>
    </div>
  );
}

/**
 * Khung màn có bảng lọc bên trái (như màn báo cáo của phần mềm kế toán để bàn), dùng cho mọi màn có lọc ngày / chi nhánh.
 *   filters  : các ô lọc như cũ (DateRange, BranchSelect, .field…) — trong bảng tự xếp dọc;
 *              BranchSelect nhiều chi nhánh thành danh sách tích chọn, áp dụng khi bấm Tìm kiếm.
 *   Tìm kiếm : áp dụng chi nhánh đã tích rồi tải lại số liệu; In: in trang.
 */
export function FilterLayout({ filters, children, onSearch, print }: { filters: ReactNode; children: ReactNode; onSearch?: () => void; print?: ReactNode }) {
  const appliers = useRef(new Set<() => boolean | void>());
  const box = useRef<HTMLDivElement>(null);
  const qc = useQueryClient();
  const ctx = useMemo<FilterPanelContext>(() => ({ register: (fn) => { appliers.current.add(fn); return () => { appliers.current.delete(fn); }; } }), []);
  const search = () => {
    for (const fn of appliers.current) if (fn() === false) return;
    // Ô tìm kiếm của màn (form gõ rồi Enter) cũng được gửi khi bấm Tìm kiếm.
    box.current?.querySelectorAll<HTMLFormElement>('form:not([data-no-search])').forEach((f) => f.requestSubmit());
    onSearch?.();
    void qc.invalidateQueries({ type: 'active' });
  };
  return (
    <FilterPanelCtx.Provider value={ctx}>
      <ReportSideLayout
        panel={
          <>
            <div className="report-filters" ref={box}>{filters}</div>
            <div className="report-actions">
              <Button type="button" variant="primary" onClick={search}><Search size={14} /> Tìm kiếm</Button>
              {print ?? <Button type="button" onClick={() => window.print()}><Printer size={14} /> In</Button>}
            </div>
          </>
        }
      >
        {children}
      </ReportSideLayout>
    </FilterPanelCtx.Provider>
  );
}
