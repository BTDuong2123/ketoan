/** Tải tệp, gửi theo từng đợt: dùng chung của màn Khởi đầu. */
import { useRef, useState, type ReactNode } from 'react';
import { FileUp } from 'lucide-react';
import { readTable } from '@ketoan/contracts/purchasing';
import '../max-stock/max-stock.css';
import { Alert, Button } from '@/components/ui';

export const S = '/api/v1/stock/init';

/** Số dòng tối đa mỗi lần gửi (tệp hàng trăm nghìn dòng vượt giới hạn một lần gửi của máy chủ). */
const CHUNK = 15000;

/**
 * Chia dòng thành từng phần theo khoá nhóm (kho / NCC): một nhóm luôn nằm trọn trong một phần (máy chủ tính đúng theo nhóm:
 * cân về 0 mã thiếu của kho, lấy dòng mới nhất của NCC). Mỗi phần ≤ CHUNK dòng (nhóm lớn hơn CHUNK thì đứng riêng một phần).
 */
export function chunksBy<T>(rows: T[], key: (r: T) => string): T[][] {
  const groups = new Map<string, T[]>();
  for (const r of rows) { const k = key(r).toUpperCase(); (groups.get(k) ?? groups.set(k, []).get(k)!).push(r); }
  const out: T[][] = [];
  let cur: T[] = [];
  for (const g of groups.values()) {
    if (cur.length && cur.length + g.length > CHUNK) { out.push(cur); cur = []; }
    cur = cur.concat(g);
  }
  if (cur.length) out.push(cur);
  return out;
}

/** Gửi từng phần nối tiếp, báo tiến độ. */
export async function sendChunks<T, R>(parts: T[][], send: (part: T[]) => Promise<R>, progress: (t: string) => void): Promise<R[]> {
  const out: R[] = [];
  for (const [i, part] of parts.entries()) { if (parts.length > 1) progress(`Đang xử lý phần ${i + 1}/${parts.length}…`); out.push(await send(part)); }
  progress('');
  return out;
}

export const sumObj = (list: Record<string, number>[]) => list.reduce<Record<string, number>>((a, o) => { for (const [k, v] of Object.entries(o)) a[k] = (a[k] ?? 0) + v; return a; }, {});
export type Spec<K extends string> = { key: K; label: string; names: string[]; required?: boolean }[];

/** Chọn tệp + sheet, đọc bảng theo tên cột (dòng tiêu đề tìm tự động). */
export function FileUpload<K extends string>({ spec, keyField, onRead, hint }: { spec: Spec<K>; keyField: K; onRead: (rows: (Record<K, string> & { row: number })[], info: string) => void; hint: ReactNode }) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState('');
  const [sheets, setSheets] = useState<{ name: string; table: unknown[][] }[]>([]);
  const [sheet, setSheet] = useState('');
  const [err, setErr] = useState('');
  const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/\s+/g, ' ').trim();
  const tableSpec = spec.map((c) => [c.key, c.names.map(fold)] as [K, string[]]);
  const read = (name: string, list = sheets) => {
    const sh = list.find((x) => x.name === name);
    if (!sh) return;
    const t = readTable(sh.table, tableSpec, keyField);
    const miss = spec.filter((c) => c.required && t.columns[c.key] === undefined).map((c) => c.label);
    if (miss.length) { setErr(`Sheet "${name}" thiếu cột: ${miss.join(', ')}`); onRead([], ''); return; }
    setErr('');
    onRead(t.rows, `${t.rows.length.toLocaleString('vi-VN')} dòng · cột nhận: ${spec.filter((c) => t.columns[c.key] !== undefined).map((c) => `${c.label} ← "${t.columns[c.key]}"`).join(', ')}`);
  };
  const pick = async (f: File) => {
    setFile(f.name); setErr('');
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.read(await f.arrayBuffer(), { type: 'array', cellDates: false });
      const list = wb.SheetNames.map((name) => ({ name, table: XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name]!, { header: 1, raw: true, defval: '' }) }));
      setSheets(list);
      // Tự chọn sheet có cột chính.
      const best = list.find((x) => readTable(x.table, tableSpec, keyField).rows.length) ?? list[0];
      if (best) { setSheet(best.name); read(best.name, list); }
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  };
  return (
    <div className="purchase-panel" style={{ margin: '0 12px 8px' }}>
      <div className="row" style={{ gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <div className="purchase-drop" style={{ flex: 1, minWidth: 320, margin: 0 }} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) void pick(f); }}>
          <FileUp size={18} /> <span>{file ? `Tệp: ${file}` : 'Kéo thả tệp Excel vào đây hoặc'}</span>
          <Button type="button" size="sm" onClick={() => input.current?.click()}>Chọn tệp…</Button>
          <input ref={input} type="file" accept=".xlsx,.xls,.csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void pick(f); e.target.value = ''; }} />
        </div>
        {sheets.length > 0 && <label className="max-stock-parent"><span>Sheet</span><select className="select input" value={sheet} onChange={(e) => { setSheet(e.target.value); read(e.target.value); }}>{sheets.map((s) => <option key={s.name} value={s.name}>{s.name}</option>)}</select></label>}
      </div>
      <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>{hint} Cột cần: {spec.map((c) => <b key={c.key} style={{ marginRight: 6 }}>{c.label}{c.required ? '*' : ''}</b>)}</div>
      {err && <Alert tone="bad" style={{ marginTop: 6 }}>{err}</Alert>}
    </div>
  );
}

export const STATUS_CHIP: Record<string, [string, string]> = { new: ['ok', 'Thêm mới'], update: ['warn', 'Cập nhật'], same: ['', 'Như cũ'], error: ['bad', 'Lỗi'], up: ['ok', 'Tăng (+)'], down: ['bad', 'Giảm (−)'] };
export const chip = (s: string) => <span className={`max-stock-chip ${STATUS_CHIP[s]?.[0] ?? ''}`}>{STATUS_CHIP[s]?.[1] ?? s}</span>;
