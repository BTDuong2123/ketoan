/** Khởi đầu: cân tồn kho theo số đếm. */
import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { DataGrid, type Column } from '@/components/DataGrid';
import { api, errorText } from '@/lib/api';
import { today } from '../data';
import { StatBlock } from '../max-stock/common';
import { qtyFmt } from '../max-stock/api';
import '../max-stock/max-stock.css';
import { Alert, Button } from '@/components/ui';
import { type Spec, chunksBy, sendChunks, S, STATUS_CHIP, chip, FileUpload } from './initial-data-common';
import { xnum } from './InitialPurchasePrices';

/* ------------------------------------------------------------------ ② cân tồn */

type StockKey = 'warehouse' | 'sku' | 'name' | 'qty';

const STOCK_SPEC: Spec<StockKey> = [
  { key: 'warehouse', label: 'Kho', names: ['Kho', 'Mã kho', 'Ma kho'], required: true },
  { key: 'sku', label: 'Mã hàng', names: ['Mã hàng', 'Mã SKU', 'SKU', 'Mã SP'], required: true },
  { key: 'name', label: 'Tên hàng', names: ['Tên hàng', 'Tên sản phẩm'] },
  { key: 'qty', label: 'Số lượng', names: ['Số lượng', 'SL', 'Tồn', 'Số lượng tồn'], required: true },
];

interface ReconRow { warehouse: string; branchCode: string; warehouseCode: string; sku: string; name: string; unit: string; fileQty: number | null; bookQty: number; diff: number; status: string; error?: string; onlyBook?: boolean }
interface ReconWh { branchCode: string; branchName: string; warehouseCode: string; warehouseName: string; warehouse: string; lines: number; up: number; down: number; same: number; errors: number; qtyUp: number; qtyDown: number }
interface ReconPv { rows: ReconRow[]; warehouses: ReconWh[]; unknownWarehouse: string[] }

export function InitialStockReconcile() {
  const qc = useQueryClient();
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [info, setInfo] = useState('');
  const [pv, setPv] = useState<ReconPv | null>(null);
  const [zero, setZero] = useState(true);
  const [date, setDate] = useState(today());
  const [note, setNote] = useState('');
  const [pick, setPick] = useState<Record<string, boolean>>({});
  const [wh, setWh] = useState('');
  const [filter, setFilter] = useState('diff');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [prog, setProg] = useState('');
  // Tên hàng không gửi (máy chủ lấy theo danh mục) — tệp lớn gửi nhẹ hơn.
  const parts = () => chunksBy(rows.map((r) => ({ warehouse: String(r.warehouse ?? '').trim(), sku: String(r.sku ?? '').trim(), qty: xnum(r.qty) })).filter((r) => r.warehouse && r.sku), (r) => r.warehouse);
  const analyse = async () => {
    setBusy(true); setMsg(null);
    try {
      const res = await sendChunks(parts(), (p) => api.post<ReconPv>(`${S}/reconcile/preview`, { docDate: date, zeroMissing: zero, note, rows: p }), setProg);
      const p: ReconPv = { rows: res.flatMap((x) => x.rows), warehouses: res.flatMap((x) => x.warehouses), unknownWarehouse: [...new Set(res.flatMap((x) => x.unknownWarehouse))] };
      setPv(p); setPick(Object.fromEntries(p.warehouses.filter((w) => w.up + w.down > 0).map((w) => [`${w.branchCode}|${w.warehouseCode}`, true]))); }
    catch (e) { setMsg({ ok: false, text: errorText(e) }); } finally { setBusy(false); }
  };
  const chosen = Object.entries(pick).filter(([, v]) => v).map(([k]) => k);
  const apply = async () => {
    if (!window.confirm(`Tạo ${chosen.length} phiếu điều chỉnh kho (ghi sổ ngay) ngày ${date.split('-').reverse().join('/')}?`)) return;
    setBusy(true); setMsg(null);
    try {
      const warehouseSet = new Set((pv?.warehouses ?? []).filter((w) => chosen.includes(`${w.branchCode}|${w.warehouseCode}`)).map((w) => w.warehouse.toUpperCase()));
      const all = parts().map((p) => p.filter((x) => warehouseSet.has(x.warehouse.toUpperCase()))).filter((p) => p.length);
      const res = await sendChunks(all, (p) => api.post<{ created: { branchCode: string; warehouseCode: string; docNo: string; lines: number; up: number; down: number }[] }>(`${S}/reconcile/import`, { docDate: date, zeroMissing: zero, note, warehouses: chosen, rows: p }), setProg);
      const r = { created: res.flatMap((x) => x.created) };
      setMsg({ ok: true, text: `Đã tạo ${r.created.length} phiếu điều chỉnh: ${r.created.map((c) => `${c.docNo} (${c.branchCode}/${c.warehouseCode}: +${c.up} / −${c.down} dòng)`).join('; ')}. Tồn trên sổ giờ khớp tệp.` });
      await analyse();
      await qc.invalidateQueries({ queryKey: ['max-stock'] });
    } catch (e) { setMsg({ ok: false, text: errorText(e) }); } finally { setBusy(false); }
  };
  const shown = useMemo(() => (pv?.rows ?? []).filter((r) => (!wh || `${r.branchCode}|${r.warehouseCode}` === wh) && (filter === 'diff' ? r.status === 'up' || r.status === 'down' : !filter || r.status === filter || (filter === 'onlyBook' && r.onlyBook))), [pv, wh, filter]);
  const whCols: Column<ReconWh>[] = [
    { key: 'pick', header: '', width: 34, noFilter: true, noSort: true, render: (w) => <input type="checkbox" disabled={!(w.up + w.down)} checked={Boolean(pick[`${w.branchCode}|${w.warehouseCode}`])} onChange={(e) => setPick({ ...pick, [`${w.branchCode}|${w.warehouseCode}`]: e.target.checked })} /> },
    { key: 'warehouse', header: 'Kho trong tệp', type: 'code', width: 100 },
    { key: 'branch', header: 'Chi nhánh / shop', width: 220, value: (w) => `${w.branchCode} ${w.branchName}`, render: (w) => <><b className="mono">{w.branchCode}</b> {w.branchName}</> },
    { key: 'warehouseCode', header: 'Kho ERP', type: 'code', width: 90 },
    { key: 'lines', header: 'Số mã', type: 'number', width: 70, sum: true },
    { key: 'up', header: 'Mã tăng', type: 'number', width: 70, sum: true },
    { key: 'down', header: 'Mã giảm', type: 'number', width: 70, sum: true },
    { key: 'same', header: 'Khớp', type: 'number', width: 70, sum: true },
    { key: 'qtyUp', header: 'SL tăng', type: 'qty', width: 80, sum: true },
    { key: 'qtyDown', header: 'SL giảm', type: 'qty', width: 80, sum: true },
    { key: 'errors', header: 'Lỗi', type: 'number', width: 60, sum: true },
    { key: 'see', header: '', width: 70, noFilter: true, noSort: true, render: (w) => <Button size="xs" onClick={() => setWh(`${w.branchCode}|${w.warehouseCode}`)}>Xem</Button> },
  ];
  const cols: Column<ReconRow>[] = [
    { key: 'status', header: 'Kết quả', width: 90, value: (r) => STATUS_CHIP[r.status]?.[1] ?? r.status, render: (r) => chip(r.status) },
    { key: 'branchCode', header: 'Chi nhánh', type: 'code', width: 100 },
    { key: 'warehouseCode', header: 'Kho', type: 'code', width: 80 },
    { key: 'sku', header: 'Mã hàng', type: 'code', width: 110 },
    { key: 'name', header: 'Tên hàng', width: 240 },
    { key: 'unit', header: 'ĐVT', width: 55 },
    { key: 'fileQty', header: 'Tồn theo tệp', type: 'qty', width: 90, className: 'max-stock-stock', render: (r) => (r.fileQty === null ? <span className="muted" title="Mã có tồn trên sổ nhưng tệp không có — cân về 0">không có</span> : qtyFmt(r.fileQty)) },
    { key: 'bookQty', header: 'Tồn trên sổ', type: 'qty', width: 90, showZero: true },
    { key: 'diff', header: 'Điều chỉnh', type: 'qty', width: 90, bold: true, render: (r) => (r.diff ? <span className={r.diff > 0 ? 'max-stock-sug' : 'max-stock-low'}>{r.diff > 0 ? '+' : ''}{qtyFmt(r.diff)}</span> : '') },
    { key: 'error', header: 'Lỗi', width: 240, render: (r) => (r.error ? <span className="purchase-bad">{r.error}</span> : '') },
  ];
  return (
    <>
      <FileUpload spec={STOCK_SPEC} keyField="sku" onRead={(r, i) => { setRows(r); setInfo(i); setPv(null); setMsg(null); setWh(''); }}
        hint={<>Tệp <b>tồn kho theo mặt hàng</b> (cột Kho = mã kho, Số lượng = tồn đúng). Phần mềm so với <b>tồn trên sổ ERP của đúng kho</b>, chênh bao nhiêu thì ghi phiếu điều chỉnh bấy nhiêu (mỗi kho một phiếu, dòng + tăng / − giảm).</>} />
      <div className="max-stock-bar">
        <label className="max-stock-parent"><span>Ngày phiếu</span><input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <label className="checkbox chk-explain"><input type="checkbox" checked={zero} onChange={(e) => { setZero(e.target.checked); setPv(null); }} /> <span><b>Mã không có trong tệp → cân về 0</b><small>Mã có tồn trên sổ ở kho đó mà tệp không có</small></span></label>
        <input className="input" style={{ width: 260 }} placeholder="Ghi chú phiếu (tuỳ chọn)" value={note} onChange={(e) => setNote(e.target.value)} />
        <span className="grow" />
        {prog && <span className="purchase-warn">{prog}</span>}
        <Button size="sm" disabled={!rows.length || busy} onClick={() => void analyse()}>Phân tích</Button>
        <Button variant="primary" disabled={!pv || !chosen.length || busy} onClick={() => void apply()}>Tạo phiếu điều chỉnh ({chosen.length} kho)</Button>
      </div>
      <div className="muted" style={{ padding: '0 12px 6px', fontSize: 12 }}>{info}</div>
      {msg && <div className={`alert ${msg.ok ? 'alert-ok' : 'alert-bad'}`} style={{ margin: '0 12px 8px' }}>{msg.text}</div>}
      {pv && <>
        {pv.unknownWarehouse.length > 0 && <Alert tone="warn" style={{ margin: '0 12px 8px' }}>Kho không có trong danh mục kho (DM12), bỏ qua: <b>{pv.unknownWarehouse.join(', ')}</b> — khai kho / sửa mã kho rồi phân tích lại.</Alert>}
        <div className="max-stock-stats">
          <StatBlock label="Kho" value={pv.warehouses.length} />
          <StatBlock label="Mã cần tăng" value={pv.rows.filter((r) => r.status === 'up').length} tone="green" active={filter === 'up'} onClick={() => setFilter('up')} />
          <StatBlock label="Mã cần giảm" value={pv.rows.filter((r) => r.status === 'down').length} tone="red" active={filter === 'down'} onClick={() => setFilter('down')} />
          <StatBlock label="Có chênh lệch" value={pv.rows.filter((r) => r.status === 'up' || r.status === 'down').length} tone="orange" active={filter === 'diff'} onClick={() => setFilter('diff')} />
          <StatBlock label="Đã khớp" value={pv.rows.filter((r) => r.status === 'same').length} tone="grey" active={filter === 'same'} onClick={() => setFilter('same')} />
          <StatBlock label="Lỗi" value={pv.rows.filter((r) => r.status === 'error').length} tone="purple" active={filter === 'error'} onClick={() => setFilter('error')} />
        </div>
        <h4 className="purchase-heading" style={{ margin: '0 12px 4px' }}>Theo kho — tích kho cần tạo phiếu</h4>
        <div style={{ padding: '0 0 8px' }}><DataGrid rows={pv.warehouses} columns={whCols} rowKey={(w) => `${w.branchCode}|${w.warehouseCode}`} storageKey="initial-stock-reconcile-warehouses" exportName={`can-ton-theo-kho-${date}`} maxHeight="260px" /></div>
        <h4 className="purchase-heading" style={{ margin: '0 12px 4px' }}>Chi tiết từng mã {wh && <><span className="max-stock-chip info">{wh.replace('|', ' / ')}</span> <Button size="xs" onClick={() => setWh('')}>Mọi kho</Button></>}</h4>
        <div className="max-stock-grid"><DataGrid rows={shown} columns={cols} rowKey={(r) => `${r.branchCode}|${r.warehouseCode}|${r.sku}|${r.warehouse}`} storageKey="initial-stock-reconcile" exportName={`can-ton-chi-tiet-${date}`} emptyText="Không có dòng nào." /></div>
      </>}
    </>
  );
}
