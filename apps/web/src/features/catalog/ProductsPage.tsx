/**
 * Danh mục mặt hàng (DM10) và phân loại hàng hoá (DM11: nhóm hàng, ngành hàng, nhãn hàng, loại hàng).
 * DM10: cây nhóm hàng bên trái; lưới Mã hàng · Tên hàng · Ghi chú · Nhóm hàng · ĐVT · Ngành hàng · Nhãn hàng · Mã VAT ra ·
 * Mã VAT vào · Nhóm hạch toán · Theo dõi. Đây là danh mục hàng CHUẨN: thêm / sửa ở form trọn (ProductFullForm — thông tin,
 * đơn vị tính + tỉ lệ, giá bảng giá công ty / chi nhánh, cờ trạng thái); hệ thống bán hàng kéo về qua /api/v1/catalog/feed.
 */
import { useMemo, useRef, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorText, ALL_ROWS } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { PageHeader } from '@/components/PageHeader';
import { ErrorBox, Field, Loading, Modal, Button, Card, Badge } from '@/components/ui';
import { DataGrid, type Column } from '@/components/DataGrid';
import { CatalogToolbar } from '@/components/CatalogToolbar';
import { ExcelImport } from '@/components/ExcelImport';
import { GroupTree } from '../posting/ProductAccountsPage';
import { ProductFullForm } from './ProductFullForm';
import { PrintButton } from '@/components/print';
import { PRODUCT_LABEL_TEMPLATES, loadLabelItems } from './productPrint';
import { useClasses, pathOf, type ClassKind } from './products-common';
import { IMPORT_COLS, downloadImportTemplate, importCall, importErrors } from './product-import';

export { useClasses, pathOf, type ClassKind } from './products-common';
export { ItemClassesPage } from './ItemClassesPage';

interface Product {
  sku: string; name: string; unit: string; postingGroupCode: string | null;
  brandCode: string | null; industryCode: string | null; groupCode: string | null; typeCode: string | null; isActive: boolean; sourceSystem: string;
  note: string; exciseRate: number | null; taxOutCode: string | null; taxInCode: string | null;
  /** Mã hàng cha (họ mã 1 cấp). */
  parentSku?: string | null;
}

interface PostingGroup { code: string; name: string; isDefault: boolean }
const SOURCE: Record<string, string> = { document: 'Tự thêm từ chứng từ', manual: 'Kế toán thêm', default: 'Dữ liệu gốc' };

/** Đường dẫn cây (cha / con / …) của một mã phân loại. */
/** Form mặt hàng mở được từ bất kỳ màn nào (phiếu, bảng giá…): tự tải phân loại hàng. sku null = thêm mới. */
export function ProductEditor({ sku, onClose, startTab, startEditing }: { sku: string | null; onClose: () => void; startTab?: string; startEditing?: boolean }) {
  const classes = { brand: useClasses('brand'), industry: useClasses('industry'), group: useClasses('group'), type: useClasses('type') };
  const groupPath = useMemo(() => pathOf(classes.group.data ?? []), [classes.group.data]);
  return <ProductFullForm sku={sku} classes={{ brand: classes.brand.data ?? [], industry: classes.industry.data ?? [], group: classes.group.data ?? [], type: classes.type.data ?? [] }} groupPath={groupPath} onClose={onClose} startTab={startTab} startEditing={startEditing} />;
}

export function ProductsPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const canWrite = can('catalog:write');
  const [search, setSearch] = useState('');
  const [applied, setApplied] = useState('');
  const [group, setGroup] = useState<string | null>(null);
  const [f, setF] = useState<Record<string, string>>({ postingGroup: '', status: 'all' });
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<(Partial<Product> & { isNew?: boolean }) | null>(null);
  const [sel, setSel] = useState<Product | null>(null);
  const exportRef = useRef<(() => void) | null>(null);
  const viewRef = useRef<Product[]>([]);
  // In tem: mặt hàng đang chọn hoặc mọi dòng đang hiện trên lưới (sau tìm, lọc); số tem mỗi mã.
  const [labelScope, setLabelScope] = useState<'sel' | 'view'>('sel');
  const [labelCopies, setLabelCopies] = useState(1);
  const labelDocs = async () => {
    const list = labelScope === 'sel' ? (sel ? [sel] : []) : viewRef.current;
    if (!list.length) return [];
    if (list.length > 200 && !window.confirm(`In tem cho ${list.length.toLocaleString('vi-VN')} mặt hàng (× ${labelCopies} tem)? Phải nạp chi tiết từng mặt hàng nên hơi lâu.`)) return [];
    return loadLabelItems(list.map((p) => p.sku), labelCopies);
  };
  const classes = { brand: useClasses('brand'), industry: useClasses('industry'), group: useClasses('group'), type: useClasses('type') };
  const groups = useQuery({ queryKey: ['groups'], queryFn: () => api.get<PostingGroup[]>('/api/v1/posting/groups'), staleTime: 60_000 });
  const params = { search: applied, page, pageSize: ALL_ROWS, group: group ?? undefined, ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)) };
  const q = useQuery({ queryKey: ['products', params], queryFn: () => api.getPage<Product[]>('/api/v1/products', params), placeholderData: keepPreviousData });
  const groupPath = useMemo(() => pathOf(classes.group.data ?? []), [classes.group.data]);
  const nameOf = (k: ClassKind, c: string | null) => (c ? classes[k].data?.find((x) => x.code === c)?.name ?? c : '');
  const set = (patch: Record<string, string>) => { setF((x) => ({ ...x, ...patch })); setPage(1); };
  const del = useMutation({ mutationFn: (sku: string) => api.delete(`/api/v1/products/${encodeURIComponent(sku)}`), onSuccess: () => { setSel(null); void qc.invalidateQueries({ queryKey: ['products'] }); } });

  // HỌ MÃ (1 cấp, mã cha lưu ở mặt hàng — quét theo mã hoặc chọn tay): mã con xếp ngay dưới mã cha, thụt vào; mã cha ghi số mã con.
  // Mã cha không có trong danh sách đang lọc thì mã con hiện như thường. Phân tích đặt hàng cộng dồn cả họ vào mã cha.
  const fam = useMemo(() => {
    const list = q.data?.data ?? [];
    const cat = new Set(list.map((p) => p.sku));
    const parent = new Map(list.map((p) => [p.sku, p.parentSku && cat.has(p.parentSku) ? p.parentSku : p.sku]));
    const kids = new Map<string, Product[]>();
    for (const p of list) { const par = parent.get(p.sku)!; if (par !== p.sku) kids.set(par, [...(kids.get(par) ?? []), p]); }
    const rows: Product[] = [];
    for (const p of list) if (parent.get(p.sku) === p.sku) rows.push(p, ...(kids.get(p.sku) ?? []));
    return { rows, parent, kids };
  }, [q.data]);
  const isChild = (p: Product) => fam.parent.get(p.sku) !== p.sku;
  const [scan, setScan] = useState<{ pw: string; busy?: boolean; msg?: string; ok?: boolean } | null>(null);
  const runScan = async () => {
    if (!scan) return;
    setScan({ ...scan, busy: true, msg: undefined });
    try {
      const r = await api.post<{ updated: number; families: number; children: number }>('/api/v1/catalog/products/scan-parents', { overwrite: false, password: scan.pw });
      setScan({ pw: '', ok: true, msg: `Đã cập nhật ${r.updated} mã. Hiện có ${r.families} mã cha, ${r.children} mã con.` });
      void qc.invalidateQueries({ queryKey: ['products'] });
    } catch (e) { setScan({ ...scan, busy: false, ok: false, msg: errorText(e) }); }
  };
  const columns: Column<Product>[] = [
    { key: 'sku', header: 'Mã hàng', type: 'code', width: 150, render: (p) => (isChild(p)
      ? <span style={{ paddingLeft: 14 }} title={`Mã con của ${fam.parent.get(p.sku)} (họ mã)`}><span className="muted">└ </span>{p.sku}</span>
      : <span>{p.sku}{fam.kids.get(p.sku)?.length ? <Badge style={{ marginLeft: 4, fontSize: 10 }} title={`Mã cha của: ${fam.kids.get(p.sku)!.map((k) => k.sku).join(', ')}`}>+{fam.kids.get(p.sku)!.length}</Badge> : null}</span>) },
    { key: 'name', header: 'Tên hàng', width: 280, render: (p) => (isChild(p) ? <span style={{ paddingLeft: 14 }} className="muted">{p.name}</span> : p.name) },
    { key: 'note', header: 'Ghi chú', width: 180 },
    { key: 'groupCode', header: 'Nhóm hàng', width: 320, value: (p) => groupPath(p.groupCode) },
    { key: 'unit', header: 'ĐVT', width: 70 },
    { key: 'industryCode', header: 'Ngành hàng', width: 140, value: (p) => nameOf('industry', p.industryCode) },
    { key: 'brandCode', header: 'Nhãn hàng', width: 140, value: (p) => nameOf('brand', p.brandCode) },
    { key: 'taxOutCode', header: 'Mã VAT ra', type: 'code', width: 90 },
    { key: 'taxInCode', header: 'Mã VAT vào', type: 'code', width: 95 },
    { key: 'exciseRate', header: 'Thuế TTĐB', type: 'number', width: 85 },
    { key: 'postingGroupCode', header: 'Nhóm hạch toán', type: 'code', width: 120, value: (p) => p.postingGroupCode ?? '(mặc định)' },
    { key: 'isActive', header: 'Theo dõi', type: 'check', width: 70 },
    { key: 'typeCode', header: 'Loại hàng', width: 120, hidden: true, value: (p) => nameOf('type', p.typeCode) },
    { key: 'sourceSystem', header: 'Nguồn', width: 130, hidden: true, value: (p) => SOURCE[p.sourceSystem] ?? p.sourceSystem },
  ];

  return (
    <>
      <PageHeader title="Mặt hàng" code="DM10" subtitle="Danh mục hàng chuẩn: thông tin, đơn vị tính + tỉ lệ quy đổi, giá bán bảng giá công ty / chi nhánh, trạng thái bán — hệ thống bán hàng kéo về" helpKey="products" />
      <div className="product-account">
        <Card className="product-account-tree">
                        <div className="product-account-tree-head">Nhóm hàng</div>
                        {classes.group.isLoading ? <Loading /> : <GroupTree classes={classes.group.data ?? []} value={group} onChange={(g) => { setGroup(g); setPage(1); }} />}
                      </Card>
        <Card className="product-account-main">
                        <CatalogToolbar
                          canWrite={canWrite}
                          hasSelection={Boolean(sel)}
                          busy={del.isPending}
                          onAdd={() => setEditing({ isNew: true, groupCode: group })}
                          onEdit={() => sel && setEditing(sel)}
                          onDelete={() => { if (sel && window.confirm(`Bạn có chắc chắn muốn xoá mặt hàng ${sel.sku} - ${sel.name}?`)) del.mutate(sel.sku); }}
                          onRefresh={() => q.refetch()}
                          onExport={() => exportRef.current?.()}
                          extra={
                            <>
                              <ExcelImport
                                columns={IMPORT_COLS} keyColumn="sku" disabled={!canWrite} buttonLabel="Nhập Excel"
                                onTemplate={() => void downloadImportTemplate()}
                                hint="Mã đã có → cập nhật (ô trống giữ nguyên); mã chưa có → thêm mới (bắt buộc Tên hàng, ĐVT)."
                                onCheck={async (rows) => { const o = await importCall(rows, true); return { ok: o.created + o.updated, okText: `${o.created} thêm mới, ${o.updated} cập nhật`, errors: importErrors(o),
                                  preview: { columns: IMPORT_COLS, rows: o.rows.map((r) => ({ row: r.row, status: r.action, values: r.values, before: r.before, errors: r.errors })) } }; }}
                                onImport={async (rows) => {
                                  const o = await importCall(rows, false);
                                  void qc.invalidateQueries({ queryKey: ['products'] });
                                  return { updated: o.created + o.updated, errors: importErrors(o).map((e) => `Dòng ${e.row} (${e.key || 'thiếu mã'}): ${e.text}`) };
                                }}
                              />
                              {canWrite && <Button size="sm" title="Quét họ mã theo mã: mã 9 số + đuôi (Z, Q, K, M, B…; trừ T có tem) là mã con của mã gốc có trong danh mục. Giữ mã cha đã chọn tay." onClick={() => setScan({ pw: '' })}>Quét cha – con theo mã</Button>}
                              <span className="row" style={{ gap: 4 }} title="In tem mã vạch / tem kệ: chọn phạm vi và số tem mỗi mã, mũi tên cạnh nút In tem để chọn mẫu (3–8 cột, tem kệ)">
                                <select className="select input" style={{ height: 30 }} value={labelScope} onChange={(e) => setLabelScope(e.target.value as 'sel' | 'view')}>
                                  <option value="sel">Tem: mã đang chọn</option><option value="view">Tem: mọi dòng đang hiện</option>
                                </select>
                                <input className="input num" type="number" min={1} max={500} style={{ width: 52, height: 30 }} value={labelCopies} title="Số tem mỗi mặt hàng" onChange={(e) => setLabelCopies(Math.max(1, Math.min(500, Math.floor(Number(e.target.value)) || 1)))} />
                                <PrintButton screen="DM10" label="In tem" templates={PRODUCT_LABEL_TEMPLATES} disabled={labelScope === 'sel' && !sel} getDocs={labelDocs} />
                              </span>
                              <span className="spacer" />
                              <form className="row" style={{ gap: 4 }} onSubmit={(e) => { e.preventDefault(); setApplied(search.trim()); setPage(1); }}>
                                <input className="input" style={{ width: 220, height: 30 }} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Tìm nhanh: mã, tên, ghi chú" />
                                <Button size="sm" type="submit">Tìm</Button>
                              </form>
                              <select className="select input" style={{ height: 30 }} value={f.postingGroup} onChange={(e) => set({ postingGroup: e.target.value })}>
                                <option value="">Mọi nhóm hạch toán</option><option value="-">(Chưa gán — nhóm mặc định)</option>
                                {(groups.data ?? []).map((g) => <option key={g.code} value={g.code}>{g.code} — {g.name}</option>)}
                              </select>
                              <select className="select input" style={{ height: 30 }} value={f.status} onChange={(e) => set({ status: e.target.value })}>
                                <option value="all">Tất cả</option><option value="active">Đang theo dõi</option><option value="inactive">Ngừng</option>
                              </select>
                            </>
                          }
                        />
                        <ErrorBox error={q.error ? errorText(q.error) : del.error ? errorText(del.error) : null} />
                        {q.isLoading ? <Loading /> : (
                          <DataGrid
                            storageKey="dm10-v2"
                            exportName="mat-hang"
                            groupable
                            exportRef={exportRef}
                            viewRef={viewRef}
                            rows={fam.rows}
                            rowKey={(p) => p.sku}
                            onSelect={setSel}
                            onRowDoubleClick={(p) => canWrite && setEditing(p)}
                            rowClassName={(p) => (p.isActive ? '' : 'muted')}
                            footerLabel={false}
                            note="tìm nhanh, lọc ở trên tải lại từ máy chủ"
                            emptyText="Chưa có mặt hàng. Bấm Quay về dữ liệu gốc để nạp danh mục mặt hàng chuẩn của công ty; mặt hàng mới cũng tự thêm khi chứng từ mang mã hàng mới hoặc hệ thống bán hàng đồng bộ qua API."
                            columns={columns}
                          />
                        )}
                      </Card>
      </div>
      {scan && (
        <Modal title="Quét cha – con theo mã (công cụ)" onClose={() => setScan(null)}
          footer={<><Button variant="primary" disabled={scan.busy || !scan.pw} onClick={() => void runScan()}>{scan.busy ? 'Đang quét…' : 'Chạy'}</Button><Button onClick={() => setScan(null)}>Đóng</Button></>}>
          <div className="full" style={{ fontSize: 13, marginBottom: 8 }}>Mã 9 số + đuôi (Z, Q, K, M, B…; trừ T có tem) nhận mã gốc làm <b>mã cha</b> nếu mã gốc có trong danh mục. Mã cha đã chọn tay ở form mặt hàng <b>được giữ nguyên</b>.</div>
          <Field label="Mật khẩu công cụ" full><input className="input" type="text" name="tool-key" autoComplete="off" data-lpignore="true" data-1p-ignore style={{ WebkitTextSecurity: 'disc' } as React.CSSProperties} value={scan.pw} autoFocus onChange={(e) => setScan({ ...scan, pw: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && scan.pw && void runScan()} /></Field>
          {scan.msg && <div className={`alert ${scan.ok ? 'alert-ok' : 'alert-bad'} full`} style={{ marginTop: 8 }}>{scan.msg}</div>}
        </Modal>
      )}
      {editing && <ProductFullForm sku={editing.isNew ? null : editing.sku ?? null} initial={editing.isNew ? { groupCode: editing.groupCode ?? null } : undefined} classes={{ brand: classes.brand.data ?? [], industry: classes.industry.data ?? [], group: classes.group.data ?? [], type: classes.type.data ?? [] }} groupPath={groupPath} onClose={() => setEditing(null)} />}
    </>
  );
}
