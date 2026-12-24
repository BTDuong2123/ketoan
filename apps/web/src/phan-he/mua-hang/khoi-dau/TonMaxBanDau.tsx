/** Khởi đầu: nạp tồn tối đa. */
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { DataGrid, type Column } from '@/components/DataGrid';
import { api, errorText } from '@/lib/api';
import { today } from '../du-lieu';
import { KhoiSo } from '../ton-max/chung';
import { num } from '../ton-max/api';
import '../ton-max/ton-max.css';
import { Button } from '@/components/ui';
import { type Spec, chunksBy, sumObj, sendChunks, S, STATUS_CHIP, chip, TaiTep } from './khoi-dau-chung';
import { xnum } from './GiaMuaBanDau';

/* ------------------------------------------------------------------ ③ tồn max */

type MaxKey = 'kho' | 'sku' | 'name' | 'max';

const MAX_SPEC: Spec<MaxKey> = [
  { key: 'kho', label: 'Kho', names: ['Kho', 'Mã kho', 'Ma kho', 'Mã chi nhánh'], required: true },
  { key: 'sku', label: 'Mã hàng', names: ['Mã hàng', 'Mã SKU', 'SKU', 'Mã SP'], required: true },
  { key: 'name', label: 'Tên hàng', names: ['Tên hàng', 'Tên sản phẩm'] },
  { key: 'max', label: 'Tồn max', names: ['Tồn max', 'Ton max', 'Max'], required: true },
];

interface MaxRow { kho: string; branchCode: string; warehouseCode: string; sku: string; name: string; max: number; oldMax: number | null; status: string; error?: string }
interface MaxPv { rows: MaxRow[]; new: number; update: number; same: number; errors: number }

export function TonMax() {
  const qc = useQueryClient();
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [info, setInfo] = useState('');
  const [pv, setPv] = useState<MaxPv | null>(null);
  const [filter, setFilter] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  // Bỏ dòng không có số max (ô trống) — không phải "max = 0".
  const [prog, setProg] = useState('');
  const parts = () => chunksBy(rows.filter((r) => xnum(r.max) !== null).map((r) => ({ kho: String(r.kho ?? '').trim(), sku: String(r.sku ?? '').trim(), max: num(String(xnum(r.max) ?? 0)) })), (r) => r.kho);
  const run = async (write: boolean) => {
    setBusy(true); setMsg(null);
    try {
      if (write) {
        const r = sumObj(await sendChunks(parts(), (p) => api.post<{ saved: number; same: number; errors: number }>(`${S}/max/import`, { rows: p }), setProg) as unknown as Record<string, number>[]);
        setMsg({ ok: true, text: `Đã ghi ${r.saved} dòng tồn max (${r.same} như cũ, ${r.errors} lỗi bỏ qua).` });
        await qc.invalidateQueries({ queryKey: ['ton-max'] });
      }
      const res = await sendChunks(parts(), (p) => api.post<MaxPv>(`${S}/max/preview`, { rows: p }), setProg);
      setPv({ rows: res.flatMap((x) => x.rows), new: res.reduce((t, x) => t + x.new, 0), update: res.reduce((t, x) => t + x.update, 0), same: res.reduce((t, x) => t + x.same, 0), errors: res.reduce((t, x) => t + x.errors, 0) });
    } catch (e) { setMsg({ ok: false, text: errorText(e) }); } finally { setBusy(false); }
  };
  const cols: Column<MaxRow>[] = [
    { key: 'status', header: 'Kết quả', width: 90, value: (r) => STATUS_CHIP[r.status]?.[1] ?? r.status, render: (r) => chip(r.status) },
    { key: 'kho', header: 'Kho trong tệp', type: 'code', width: 100 },
    { key: 'branchCode', header: 'Chi nhánh', type: 'code', width: 110 },
    { key: 'warehouseCode', header: 'Kho ERP', type: 'code', width: 90 },
    { key: 'sku', header: 'Mã hàng', type: 'code', width: 110 },
    { key: 'name', header: 'Tên hàng', width: 260 },
    { key: 'oldMax', header: 'Max đang có', type: 'qty', width: 90 },
    { key: 'max', header: 'Max mới', type: 'qty', width: 90, bold: true, showZero: true },
    { key: 'error', header: 'Lỗi', width: 240, render: (r) => (r.error ? <span className="mh-bad">{r.error}</span> : '') },
  ];
  const shown = (pv?.rows ?? []).filter((r) => !filter || r.status === filter);
  return (
    <>
      <TaiTep spec={MAX_SPEC} keyField="sku" onRead={(r, i) => { setRows(r); setInfo(i); setPv(null); setMsg(null); }}
        hint={<>Tệp tồn max theo kho (Kho, Mã hàng, Tồn max — như tệp tồn kho theo mặt hàng có cột Tồn max). Ghi vào <b>Tồn max (MH16)</b>, tồn min = 0; mức cũ thì đè. Ô Tồn max trống thì bỏ qua dòng.</>} />
      <div className="tm-bar">
        <span className="muted" style={{ fontSize: 12 }}>{info}</span><span className="grow" />
        {prog && <span className="mh-warn">{prog}</span>}
        <Button size="sm" disabled={!rows.length || busy} onClick={() => void run(false)}>Phân tích</Button>
        <Button variant="primary" disabled={!pv || busy || !(pv.new + pv.update)} onClick={() => void run(true)}>Ghi tồn max ({pv ? pv.new + pv.update : 0})</Button>
      </div>
      {msg && <div className={`alert ${msg.ok ? 'alert-ok' : 'alert-bad'}`} style={{ margin: '0 12px 8px' }}>{msg.text}</div>}
      {pv && <>
        <div className="tm-stats">
          <KhoiSo label="Dòng" value={pv.rows.length} active={!filter} onClick={() => setFilter('')} />
          <KhoiSo label="Thêm mới" value={pv.new} tone="green" active={filter === 'new'} onClick={() => setFilter('new')} />
          <KhoiSo label="Cập nhật" value={pv.update} tone="orange" active={filter === 'update'} onClick={() => setFilter('update')} />
          <KhoiSo label="Như cũ" value={pv.same} tone="grey" active={filter === 'same'} onClick={() => setFilter('same')} />
          <KhoiSo label="Lỗi (kho / mã)" value={pv.errors} tone="red" active={filter === 'error'} onClick={() => setFilter('error')} />
        </div>
        <div className="tm-grid"><DataGrid rows={shown} columns={cols} rowKey={(r) => `${r.kho}|${r.sku}`} storageKey="khoi-dau-max" exportName={`khoi-dau-ton-max-${today()}`} emptyText="Không có dòng nào." /></div>
      </>}
    </>
  );
}
