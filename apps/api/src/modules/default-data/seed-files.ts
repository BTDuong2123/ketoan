/** Đọc tệp dữ liệu gốc (db/seed). */
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { Errors } from '../../core/errors.js';
import { SEEDS_DIR } from '../../db/paths.js';

interface Head { _table: string; _description: string; _columns: string[] }
const cache = new Map<string, { mtime: number; head: Head; rows: Record<string, unknown>[] }>();

/** Đọc một tệp JSONL dữ liệu gốc (có bộ nhớ đệm theo thời điểm sửa tệp). */
export function readSeed<T = Record<string, unknown>>(file: string): { head: Head; rows: T[] } {
  const full = path.join(SEEDS_DIR, file);
  let mtime: number;
  try { mtime = statSync(full).mtimeMs; } catch { throw Errors.notFound(`tệp dữ liệu gốc ${file}`); }
  const hit = cache.get(full);
  if (hit && hit.mtime === mtime) return hit as unknown as { head: Head; rows: T[] };
  const lines = readFileSync(full, 'utf8').split('\n').filter((l) => l.trim());
  const parsed = lines.map((l) => JSON.parse(l) as Record<string, unknown>);
  const head = (parsed[0]?._table ? parsed.shift() : { _table: file, _description: '', _columns: [] }) as unknown as Head;
  const entry = { mtime, head, rows: parsed };
  cache.set(full, entry);
  return entry as unknown as { head: Head; rows: T[] };
}

/** Bộ tài khoản, loại thuế của mặt hàng theo tệp gốc (dùng khi mặt hàng chưa có trong phần mềm). */
export function seedProduct(sku: string): { postingGroupCode: string | null; taxOutCode: string | null } | undefined {
  let rows: SeedItem[];
  try { rows = readSeed<SeedItem>('product-accounts.jsonl').rows; } catch { return undefined; }
  let idx = itemIndex.get(rows);
  if (!idx) { idx = new Map(rows.map((r) => [r.sku, r])); itemIndex.clear(); itemIndex.set(rows, idx); }
  const r = idx.get(sku);
  return r ? { postingGroupCode: r.posting_group, taxOutCode: r.tax_out } : undefined;
}

export interface SeedItem { sku: string; name: string; unit: string; posting_group: string | null; tax_out: string | null; tax_in: string | null; category_path: string; note?: string; excise_rate?: number | null }
const itemIndex = new Map<SeedItem[], Map<string, SeedItem>>();

export function splitCsv(line: string): string[] {
  const out: string[] = []; let cell = ''; let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (q) { if (ch === '"' && line[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; }
    else if (ch === '"') q = true; else if (ch === ',') { out.push(cell); cell = ''; } else cell += ch;
  }
  out.push(cell);
  return out;
}
