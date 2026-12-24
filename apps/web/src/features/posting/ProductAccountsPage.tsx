/**
 * Mặt hàng – tài khoản (ACC17).
 *  - Trái: cây nhóm hàng; bấm một nhóm để xem mặt hàng của nhóm và các nhóm con.
 *  - Phải: lưới Mã hàng · Tên hàng · Ghi chú · TK kho · TK giá vốn · TK doanh thu · TK chiết khấu · TK hàng bán trả lại ·
 *    Mã VAT ra · Thuế TTĐB · Mã VAT vào. Bấm đúp vào ô để sửa ngay trên lưới; dòng đã sửa tô màu; bấm Ghi để lưu.
 *  - "Gán cùng giá trị": đặt một cột cho mọi dòng đang hiện (sau khi lọc ở hàng lọc của lưới).
 *  - Nhập Excel theo tiêu đề cột; "Tạo mẫu nhập liệu" = xuất lưới đang xem.
 *  - Thẻ "Nhóm hạch toán": các bộ tài khoản. Sửa tài khoản của mặt hàng thì phần mềm gán mặt hàng sang nhóm có
 *    đúng bộ tài khoản đó (chưa có thì tự tạo nhóm NHT-Txxx), nên bộ định khoản luôn đọc theo nhóm.
 */
import { useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, RefreshCw, Save, Undo2 } from 'lucide-react';
import { api, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { PageHeader } from '@/components/PageHeader';
import { ErrorBox, Loading, Button, Card, Tab, Tabs } from '@/components/ui';
import { DataGrid, type Column } from '@/components/DataGrid';
import { ExcelImport, type ImportResult } from '@/components/ExcelImport';
import { useAccountList } from '@/components/pickers';
import { GroupsPanel } from './GroupsPage';
import { type EditKey, type ItemClass, type TaxCode, EDIT_COLS } from './product-accounts-common';
import { GroupTree } from './GroupTree';
import { BulkDialog } from './BulkDialog';

export { GroupTree } from './GroupTree';

interface Item {
  sku: string; name: string; unit: string; note: string; exciseRate: number | null; postingGroupCode: string | null; effectiveGroup: string | null;
  taxOutCode: string | null; taxInCode: string | null; groupCode: string | null; isActive: boolean;
  inventoryAccount: string | null; cogsAccount: string | null; revenueAccount: string | null; discountAccount: string | null; salesReturnAccount: string | null;
}

type Patch = Partial<Record<EditKey, string>>;
const raw = (it: Item, k: EditKey): string => (k === 'exciseRate' ? (it.exciseRate === null ? '' : String(it.exciseRate)) : String(it[k] ?? ''));

export function ProductAccountsPage() {
  const [tab, setTab] = useState<'items' | 'groups'>('items');
  return (
    <>
      <PageHeader title="Mặt hàng – tài khoản" code="ACC17" subtitle="Tài khoản kho, giá vốn, doanh thu, chiết khấu, hàng bán trả lại và loại thuế của từng mặt hàng" helpKey="item-classes" />
      <Tabs style={{ marginBottom: 8 }}>
                  <Tab active={tab === 'items'} onClick={() => setTab('items')}>Mặt hàng – tài khoản</Tab>
                  <Tab active={tab === 'groups'} onClick={() => setTab('groups')}>Nhóm hạch toán</Tab>
                </Tabs>
      {tab === 'items' ? <ItemsPanel /> : <GroupsPanel />}
    </>
  );
}

function ItemsPanel() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const canWrite = can('settings:write');
  const [group, setGroup] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [applied, setApplied] = useState('');
  const [changes, setChanges] = useState<Record<string, Patch>>({});
  const [editing, setEditing] = useState<{ sku: string; key: EditKey } | null>(null);
  const [bulk, setBulk] = useState(false);
  const [result, setResult] = useState<{ updated: number; createdGroups: string[]; errors: string[] } | null>(null);
  const exportRef = useRef<(() => void) | null>(null);
  const viewRef = useRef<Item[]>([]);

  const classes = useQuery({ queryKey: ['item-classes', 'group'], queryFn: () => api.get<ItemClass[]>('/api/v1/item-classes/group'), staleTime: 300_000 });
  const taxes = useQuery({ queryKey: ['tax-codes'], queryFn: () => api.get<TaxCode[]>('/api/v1/tax-codes'), staleTime: 60_000 }).data ?? [];
  const accounts = useAccountList().data ?? [];
  const q = useQuery({
    queryKey: ['product-accounts', group, applied],
    queryFn: () => api.getPage<Item[]>('/api/v1/product-accounts', { group: group ?? undefined, search: applied || undefined }),
  });
  const items = q.data?.data ?? [];
  const dirty = Object.keys(changes).length;

  const value = (it: Item, k: EditKey) => changes[it.sku]?.[k] ?? raw(it, k);
  const setCell = (it: Item, k: EditKey, v: string) => setChanges((c) => {
    const next = { ...(c[it.sku] ?? {}) };
    if (v === raw(it, k)) delete next[k]; else next[k] = v;
    const out = { ...c };
    if (Object.keys(next).length) out[it.sku] = next; else delete out[it.sku];
    return out;
  });

  const save = useMutation({
    mutationFn: async (list: Record<string, Patch>) => {
      const body = Object.entries(list).map(([sku, p]) => {
        const x: Record<string, unknown> = { sku };
        for (const [k, v] of Object.entries(p)) {
          if (k === 'exciseRate') x.exciseRate = v === '' ? null : Number(v.replace(',', '.'));
          else if (k === 'note') x.note = v;
          else x[k] = v === '' ? null : v.trim();
        }
        return x;
      });
      const out = { updated: 0, createdGroups: [] as string[], errors: [] as string[] };
      for (let i = 0; i < body.length; i += 5000) {
        const r = await api.put<{ updated: number; createdGroups: string[]; errors: string[] }>('/api/v1/product-accounts', { items: body.slice(i, i + 5000) });
        out.updated += r.updated; out.createdGroups.push(...r.createdGroups); out.errors.push(...r.errors);
      }
      return out;
    },
    onSuccess: (r, list) => {
      setResult(r);
      // Dòng lỗi giữ lại để sửa tiếp; dòng đã ghi bỏ khỏi danh sách thay đổi.
      const bad = new Set(r.errors.map((e) => e.split(':')[0]!));
      setChanges(Object.fromEntries(Object.entries(list).filter(([sku]) => bad.has(sku))));
      void qc.invalidateQueries({ queryKey: ['product-accounts'] });
      void qc.invalidateQueries({ queryKey: ['groups'] });
    },
  });

  const importRows = async (rows: Record<string, string>[]): Promise<ImportResult> => {
    const list: Record<string, Patch> = {};
    for (const r of rows) {
      const p: Patch = {};
      for (const c of EDIT_COLS) if (r[c.key] !== undefined && r[c.key] !== '') p[c.key] = r[c.key];
      if (Object.keys(p).length) list[r.sku!] = p;
    }
    const r = await save.mutateAsync(list);
    return { updated: r.updated, skipped: rows.length - r.updated - r.errors.length, errors: [...r.errors, ...(r.createdGroups.length ? [`Đã tạo nhóm hạch toán mới: ${r.createdGroups.join(', ')}`] : [])] };
  };

  const accountList = useMemo(() => accounts.filter((a) => a.isPosting && a.isActive !== false), [accounts]);
  const editor = (it: Item, c: (typeof EDIT_COLS)[number]) => {
    const v = value(it, c.key);
    const done = (x: string) => { setCell(it, c.key, x); setEditing(null); };
    const keys = (e: React.KeyboardEvent<HTMLInputElement | HTMLSelectElement>) => { if (e.key === 'Enter') done((e.target as HTMLInputElement).value); if (e.key === 'Escape') setEditing(null); };
    if (c.kind === 'taxOut' || c.kind === 'taxIn') {
      const dir = c.kind === 'taxOut' ? 'output' : 'input';
      return (
        <select autoFocus className="cell-edit" defaultValue={v} onChange={(e) => done(e.target.value)} onBlur={(e) => done(e.target.value)} onKeyDown={keys}>
          <option value="">(trống)</option>
          {taxes.filter((t) => t.direction === dir && (t.isActive || t.code === v)).map((t) => <option key={t.code} value={t.code}>{t.code} — {t.name}</option>)}
        </select>
      );
    }
    return <input autoFocus className={`cell-edit ${c.kind === 'number' ? 'num' : ''}`} list={c.kind === 'account' ? 'acc17-accounts' : undefined} defaultValue={v} onBlur={(e) => done(e.target.value)} onKeyDown={keys} />;
  };

  const columns: Column<Item>[] = [
    { key: 'sku', header: 'Mã hàng', type: 'code', width: 110 },
    { key: 'name', header: 'Tên hàng', width: 260 },
    ...EDIT_COLS.map((c): Column<Item> => ({
      key: c.key, header: c.header, width: c.width, type: c.kind === 'account' || c.kind === 'taxOut' || c.kind === 'taxIn' ? 'code' : undefined,
      value: (it) => value(it, c.key),
      render: (it) => (editing?.sku === it.sku && editing.key === c.key ? editor(it, c) : (
        <span className={`cell-view ${changes[it.sku]?.[c.key] !== undefined ? 'changed' : ''}`} onDoubleClick={(e) => { e.stopPropagation(); if (canWrite) setEditing({ sku: it.sku, key: c.key }); }} title={canWrite ? 'Bấm đúp để sửa' : undefined}>
          {value(it, c.key) || ' '}
        </span>
      )),
    })),
    { key: 'unit', header: 'ĐVT', width: 70, hidden: true },
    { key: 'effectiveGroup', header: 'Nhóm hạch toán', type: 'code', width: 110, hidden: true },
    { key: 'groupCode', header: 'Nhóm hàng', type: 'code', width: 90, hidden: true },
  ];

  return (
    <div className="product-account">
      <datalist id="acc17-accounts">{accountList.map((a) => <option key={a.code} value={a.code}>{a.name}</option>)}</datalist>
      <Card className="product-account-tree">
                  <div className="product-account-tree-head">Nhóm hàng</div>
                  {classes.isLoading ? <Loading /> : <GroupTree classes={classes.data ?? []} value={group} onChange={(g) => { setGroup(g); setEditing(null); }} />}
                </Card>
      <Card className="product-account-main">
                  <div className="catalog-toolbar">
                    <Button size="sm" disabled={!canWrite || !dirty || save.isPending} onClick={() => save.mutate(changes)} title="Lưu các ô đã sửa"><Save size={14} /> Ghi{dirty ? ` (${dirty})` : ''}</Button>
                    <Button size="sm" disabled={!dirty} onClick={() => { if (window.confirm('Bỏ mọi ô đã sửa chưa ghi?')) setChanges({}); }}><Undo2 size={14} /> Huỷ thay đổi</Button>
                    <Button size="sm" disabled={!canWrite || !items.length} onClick={() => setBulk(true)} title="Đặt một cột cho mọi dòng đang hiện"><Copy size={14} /> Gán cùng giá trị</Button>
                    <Button size="sm" disabled={q.isFetching} onClick={() => void q.refetch()} title="Nạp lại dữ liệu mới nhất từ máy chủ"><RefreshCw size={14} className={q.isFetching ? 'spin' : undefined} /> {q.isFetching ? 'Đang nạp…' : 'Nạp'}</Button>
                    <ExcelImport columns={[{ key: 'sku', header: 'Mã hàng' }, ...EDIT_COLS.map((c) => ({ key: c.key, header: c.header }))]} keyColumn="sku" disabled={!canWrite} onImport={importRows} onTemplate={() => exportRef.current?.()} />
                    <span className="spacer" />
                    <form className="row" style={{ gap: 4 }} onSubmit={(e) => { e.preventDefault(); setApplied(search.trim()); }}>
                      <input className="input" style={{ width: 220, height: 30 }} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Tìm mã, tên, ghi chú (mọi nhóm)" />
                      <Button size="sm" type="submit">Tìm</Button>
                    </form>
                  </div>
                  {result && (
                    <div className={`alert ${result.errors.length ? 'alert-bad' : 'alert-ok'}`} style={{ margin: 8 }}>
                      Đã ghi {result.updated.toLocaleString('vi-VN')} mặt hàng.{result.createdGroups.length ? ` Tạo nhóm hạch toán mới: ${result.createdGroups.join(', ')}.` : ''}
                      {result.errors.length > 0 && <div style={{ maxHeight: 140, overflow: 'auto', marginTop: 4 }}>{result.errors.slice(0, 100).map((e, i) => <div key={i}>{e}</div>)}</div>}
                      <Button variant="ghost" size="sm" style={{ marginLeft: 8 }} onClick={() => setResult(null)}>Ẩn</Button>
                    </div>
                  )}
                  <ErrorBox error={q.error ? errorText(q.error) : save.error ? errorText(save.error) : null} />
                  {q.isLoading ? <Loading /> : (
                    <DataGrid
                      storageKey="acc17-items"
                      exportName="mat-hang-tai-khoan"
                      groupable
                      exportRef={exportRef}
                      viewRef={viewRef}
                      rows={items}
                      rowKey={(it) => it.sku}
                      rowClassName={(it) => [changes[it.sku] ? 'row-changed' : '', it.isActive ? '' : 'muted'].join(' ')}
                      footerLabel={false}
                      note={group ? undefined : 'mọi nhóm hàng'}
                      emptyText="Không có mặt hàng nào trong nhóm này"
                      columns={columns}
                    />
                  )}
                </Card>
      {bulk && (
        <BulkDialog
          count={viewRef.current.length}
          taxes={taxes}
          onClose={() => setBulk(false)}
          onApply={(k, v) => {
            setChanges((c) => {
              const out = { ...c };
              for (const it of viewRef.current) {
                const next = { ...(out[it.sku] ?? {}) };
                if (v === raw(it, k)) delete next[k]; else next[k] = v;
                if (Object.keys(next).length) out[it.sku] = next; else delete out[it.sku];
              }
              return out;
            });
            setBulk(false);
          }}
        />
      )}
    </div>
  );
}
