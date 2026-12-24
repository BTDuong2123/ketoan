/** Khởi đầu: nạp giá mua từ Excel. */
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { DataGrid, type Column } from '@/components/DataGrid';
import { api, errorText } from '@/lib/api';
import { today } from '../data';
import { StatBlock } from '../max-stock/common';
import '../max-stock/max-stock.css';
import { Button } from '@/components/ui';
import { type Spec, chunksBy, sendChunks, S, sumObj, STATUS_CHIP, chip, FileUpload } from './initial-data-common';

/* ------------------------------------------------------------------ ① giá mua */

type PriceKey = 'supplierCode' | 'supplierName' | 'sku' | 'name' | 'unit' | 'qty' | 'total' | 'pack' | 'date';

const PRICE_SPEC: Spec<PriceKey> = [
  { key: 'supplierCode', label: 'Mã NCC', names: ['Mã NCC', 'Ma NCC', 'NCC', 'Supplier code'], required: true },
  { key: 'supplierName', label: 'Nhà cung cấp', names: ['Nhà cung cấp', 'Tên NCC', 'Supplier', 'Supplier name'] },
  { key: 'sku', label: 'Mã hàng', names: ['Mã hàng', 'Mã SKU', 'SKU', 'Mã SP'], required: true },
  { key: 'name', label: 'Tên hàng', names: ['Tên hàng', 'Tên sản phẩm'] },
  { key: 'unit', label: 'ĐVT', names: ['ĐVT', 'Đơn vị tính', 'DVT'] },
  { key: 'qty', label: 'Số lượng', names: ['Số lượng', 'SL', 'Quantity'], required: true },
  { key: 'total', label: 'TT trước VAT', names: ['TT trước VAT', 'Thành tiền trước VAT', 'Tổng trước VAT', 'Total before VAT'], required: true },
  { key: 'pack', label: 'Quy cách', names: ['Quy cách sl / 1 thùng', 'SL / 1 thùng', 'Quy cách'] },
  { key: 'date', label: 'Ngày tạo', names: ['Ngày tạo', 'Ngày', 'Ngày chứng từ', 'Created at'] },
];

interface PriceRow { supplierCode: string; supplierName: string; sku: string; name: string; unit: string; price: number; qty: number; totalBeforeVat: number; date?: string; rows: number[]; status: string; oldPrice: number | null; supplierExists: boolean; error?: string }
interface PricePv { rows: PriceRow[]; skipped: Record<string, number>; rawRows: number; suppliers: { code: string; name: string; exists: boolean; rows: number; new: number; update: number; same: number; error: number }[] }

/** Ô số Excel (số thật, hoặc chữ kiểu 1.234,5 / 1,234.5). */
export const xnum = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = String(v ?? '').trim();
  if (!s) return null;
  const t = /,\d{1,2}$/.test(s) ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  const n = Number(t.replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? n : null;
};

/** Ngày Excel (số ngày từ 1900) → dd/mm/yyyy; chữ giữ nguyên. */
const xdate = (v: unknown) => { const n = typeof v === 'number' ? v : /^\d{5}(\.\d+)?$/.test(String(v ?? '').trim()) ? Number(v) : NaN; if (n > 20000 && n < 80000) { v = n; const d = new Date(Math.round(((v as number) - 25569) * 86400000)); return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`; } return String(v ?? '').trim(); };

export function InitialPurchasePrices() {
  const qc = useQueryClient();
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [info, setInfo] = useState('');
  const [pv, setPv] = useState<PricePv | null>(null);
  const [filter, setFilter] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [prog, setProg] = useState('');
  const parts = () => chunksBy(rows.map((r) => ({ row: r.row, supplierCode: String(r.supplierCode ?? '').trim(), supplierName: String(r.supplierName ?? ''), sku: String(r.sku ?? '').trim(), name: String(r.name ?? ''), unit: String(r.unit ?? ''), qty: xnum(r.qty), totalBeforeVat: xnum(r.total), pack: xnum(r.pack), date: xdate(r.date) || undefined })), (r) => r.supplierCode);
  const preview = async () => {
    const res = await sendChunks(parts(), (p) => api.post<PricePv>(`${S}/prices/preview`, { rows: p }), setProg);
    return { rows: res.flatMap((x) => x.rows), suppliers: res.flatMap((x) => x.suppliers), rawRows: res.reduce((t, x) => t + x.rawRows, 0), skipped: sumObj(res.map((x) => x.skipped)) } as PricePv;
  };
  const run = async (write: boolean) => {
    setBusy(true); setMsg(null);
    try {
      if (!write) { setPv(await preview()); return; }
      const res = await sendChunks(parts(), (p) => api.post<{ added: number; updated: number; same: number; errors: number; createdSuppliers: number }>(`${S}/prices/import`, { rows: p }), setProg);
      const r = sumObj(res as unknown as Record<string, number>[]);
      setMsg({ ok: true, text: `Đã ghi: ${r.added} giá mới, ${r.updated} giá cập nhật, ${r.same} như cũ (bỏ qua), ${r.errors} dòng lỗi; tạo ${r.createdSuppliers} NCC mới.` });
      setPv(await preview());
      await qc.invalidateQueries({ queryKey: ['purchasing'] });
    } catch (e) { setMsg({ ok: false, text: errorText(e) }); } finally { setBusy(false); setProg(''); }
  };
  const shown = (pv?.rows ?? []).filter((r) => !filter || r.status === filter);
  const cols: Column<PriceRow>[] = [
    { key: 'status', header: 'Kết quả', width: 96, value: (r) => STATUS_CHIP[r.status]?.[1] ?? r.status, render: (r) => chip(r.status) },
    { key: 'supplierCode', header: 'Mã NCC', type: 'code', width: 100, render: (r) => <span>{r.supplierCode}{!r.supplierExists && <span className="max-stock-chip info" style={{ marginLeft: 4 }}>NCC mới</span>}</span> },
    { key: 'supplierName', header: 'Nhà cung cấp', width: 200 },
    { key: 'sku', header: 'Mã hàng', type: 'code', width: 110 },
    { key: 'name', header: 'Tên hàng', width: 230 },
    { key: 'unit', header: 'ĐVT', width: 60 },
    { key: 'qty', header: 'SL dòng', type: 'qty', width: 70 },
    { key: 'totalBeforeVat', header: 'TT trước VAT', type: 'money', width: 105 },
    { key: 'price', header: 'Giá mua (chưa VAT)', type: 'money', width: 110, bold: true },
    { key: 'oldPrice', header: 'Giá đang có', type: 'money', width: 100 },
    { key: 'date', header: 'Ngày dòng', width: 95 },
    { key: 'error', header: 'Lỗi', width: 260, render: (r) => (r.error ? <span className="purchase-bad">{r.error}</span> : '') },
  ];
  return (
    <>
      <FileUpload spec={PRICE_SPEC} keyField="sku" onRead={(r, i) => { setRows(r); setInfo(i); setPv(null); setMsg(null); }}
        hint={<>Tệp dòng phiếu nhập (Excel xuất từ màn phiếu nhập / hàng mua). Mỗi NCC × mã × ĐVT lấy dòng <b>mới nhất</b>; giá = TT trước VAT ÷ SL; bỏ dòng TT &lt; 1 (trả hàng, hàng tặng); không có cột ĐVT thì giá theo ĐVT nhỏ nhất. NCC chưa có thì tạo; giá cũ thì đè.</>} />
      <div className="max-stock-bar">
        <span className="muted" style={{ fontSize: 12 }}>{info}</span><span className="grow" />
        {prog && <span className="purchase-warn">{prog}</span>}
        <Button size="sm" disabled={!rows.length || busy} onClick={() => void run(false)}>Phân tích</Button>
        <Button variant="primary" disabled={!pv || busy || !pv.rows.some((r) => r.status === 'new' || r.status === 'update')} onClick={() => void run(true)}>Ghi giá mua ({(pv?.rows ?? []).filter((r) => r.status === 'new' || r.status === 'update').length})</Button>
      </div>
      {msg && <div className={`alert ${msg.ok ? 'alert-ok' : 'alert-bad'}`} style={{ margin: '0 12px 8px' }}>{msg.text}</div>}
      {pv && <>
        <div className="max-stock-stats">
          <StatBlock label="Dòng trong tệp" value={pv.rawRows.toLocaleString('vi-VN')} active={!filter} onClick={() => setFilter('')} hint={`Bỏ qua: ${Object.entries(pv.skipped).filter(([, v]) => v).map(([k, v]) => `${({ empty: 'trống', noSku: 'thiếu mã', noSupplier: 'thiếu NCC', badQty: 'SL ≤ 0', badTotal: 'TT < 1', older: 'dòng cũ hơn' } as Record<string, string>)[k] ?? k} ${v}`).join(', ')}`} />
          <StatBlock label="NCC" value={`${pv.suppliers.length} (${pv.suppliers.filter((s) => !s.exists).length} mới)`} tone="purple" />
          <StatBlock label="Giá mới" value={pv.rows.filter((r) => r.status === 'new').length} tone="green" active={filter === 'new'} onClick={() => setFilter('new')} />
          <StatBlock label="Cập nhật giá" value={pv.rows.filter((r) => r.status === 'update').length} tone="orange" active={filter === 'update'} onClick={() => setFilter('update')} />
          <StatBlock label="Như cũ" value={pv.rows.filter((r) => r.status === 'same').length} tone="grey" active={filter === 'same'} onClick={() => setFilter('same')} />
          <StatBlock label="Lỗi (mã / ĐVT)" value={pv.rows.filter((r) => r.status === 'error').length} tone="red" active={filter === 'error'} onClick={() => setFilter('error')} />
        </div>
        <div className="max-stock-grid"><DataGrid rows={shown} columns={cols} rowKey={(r) => `${r.supplierCode}|${r.sku}|${r.unit}`} storageKey="initial-prices" exportName={`khoi-dau-gia-mua-${today()}`} emptyText="Không có dòng nào." /></div>
      </>}
    </>
  );
}
