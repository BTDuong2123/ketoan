/**
 * Đối tượng (DM03: khách hàng, nhà cung cấp, nhân viên, nội bộ…) và nhóm đối tượng (DM08).
 * Lưới theo thứ tự cột của danh mục khách hàng: Mã KH, Tên KH, Địa chỉ NR, Điện thoại, Di động, Nhóm KH, Người đại diện,
 * Địa chỉ cty, MST, Fax, Email, Website, Chức vụ, Ngày tạo KH, Theo dõi, Người QL, Chi nhánh QL, Ghi chú, Tên viết tắt,
 * Tên công ty, Tài khoản NH, Chủ TK, Mở tại, Giới hạn nợ, Giới hạn ngày nợ, Giới hạn số phiếu nợ, Người tạo.
 * Form theo màn "Khách hàng / Nhà cung cấp" phần mềm cũ: Thuộc kiểu ở đầu; ba thẻ Thông tin chung · Mua bán hàng (công nợ, tài khoản)
 * · Nội bộ quản lý; mã tự nhảy theo dãy mã của nhóm, tạo mới trùng mã bị chặn, hỏi khi số điện thoại / MST đã có.
 * Đối tượng tự tạo khi chứng từ gửi kèm thông tin khách, hoặc đồng bộ qua API (PUT /api/v1/partners);
 * chứng từ gửi sang không ghi đè thông tin kế toán bổ sung.
 */
import { useEffect, useRef, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorText, ALL_ROWS } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { PageHeader } from '@/components/PageHeader';
import { ErrorBox, Loading, Button, Card } from '@/components/ui';
import { DataGrid, type Column } from '@/components/DataGrid';
import { CatalogToolbar } from '@/components/CatalogToolbar';
import { ListPicker } from '@/components/pickers';
import { type Partner, useGroups, useEmployees, KIND } from './partners-common';
import { PartnerForm } from './PartnerForm';

export { PartnerEditor } from './PartnerForm';
export { PartnerGroupsPage } from './PartnerGroupsPage';

/** Màn tách riêng theo kiểu đối tượng: tiêu đề, mã màn, chữ viết tắt trên tên cột. */
const SCREENS: Record<string, { title: string; code: string; subtitle: string; abbr: string }> = {
  customer: { title: 'Khách hàng', code: 'DM12', subtitle: 'Đối tượng kiểu khách hàng: khách mua buôn, khách lẻ, cửa hàng đối tác', abbr: 'KH' },
  supplier: { title: 'Nhà cung cấp', code: 'DM13', subtitle: 'Đối tượng kiểu nhà cung cấp: NCC hàng hoá, tài sản / dịch vụ, chủ nhà, cơ quan nhà nước', abbr: 'NCC' },
};

/**
 * Danh sách đối tượng. fixedKind: màn tách riêng một kiểu (Khách hàng DM12, Nhà cung cấp DM13) — chỉ hiện
 * đối tượng kiểu đó, lọc nhóm theo kiểu, thêm mới mặc định "Thuộc kiểu" là kiểu của màn.
 */
export function PartnersPage({ fixedKind }: { fixedKind?: 'customer' | 'supplier' } = {}) {
  const screen = fixedKind ? SCREENS[fixedKind] : undefined;
  const abbr = screen?.abbr ?? 'KH';
  const { can } = useAuth();
  const qc = useQueryClient();
  const canWrite = can('catalog:write');
  const [search, setSearch] = useState('');
  const [applied, setApplied] = useState('');
  const [f, setF] = useState({ groupCode: '', kind: fixedKind ?? '', status: 'all' });
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<(Partial<Partner> & { isNew?: boolean }) | null>(null);
  const [sel, setSel] = useState<Partner | null>(null);
  const exportRef = useRef<(() => void) | null>(null);
  const groups = useGroups();
  const employees = useEmployees();
  // ?them=1: mở thẳng form thêm mới (nút "+" chọn đối tượng ở trang quản trị).
  useEffect(() => {
    if (canWrite && new URLSearchParams(window.location.search).get('them') === '1') {
      setEditing({ isNew: true, kind: fixedKind ?? 'customer', isActive: true, groupCode: null });
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const params = { search: applied, page, pageSize: ALL_ROWS, groupCode: f.groupCode || undefined, kind: f.kind || undefined, status: f.status };
  const q = useQuery({ queryKey: ['partners', params], queryFn: () => api.getPage<Partner[]>('/api/v1/partners', params), placeholderData: keepPreviousData });
  const groupChoices = (groups.data ?? []).filter((g) => !fixedKind || g.kind === 'any' || g.kind === fixedKind);
  const groupName = (c: string | null) => (c ? groups.data?.find((g) => g.code === c)?.name ?? c : '');
  const empName = (c: string | null) => (c ? employees.data?.find((e) => e.code === c)?.name ?? c : '');
  const set = (patch: Partial<typeof f>) => { setF((x) => ({ ...x, ...patch })); setPage(1); };
  const del = useMutation({ mutationFn: (code: string) => api.delete(`/api/v1/partners/${encodeURIComponent(code)}`), onSuccess: () => { setSel(null); void qc.invalidateQueries({ queryKey: ['partners'] }); } });

  const columns: Column<Partner>[] = [
    { key: 'code', header: `Mã ${abbr}`, type: 'code', width: 120 },
    { key: 'name', header: `Tên ${abbr}`, width: 240 },
    { key: 'address', header: 'Địa chỉ NR', width: 220 },
    { key: 'phone', header: 'Điện thoại', type: 'code', width: 110 },
    { key: 'mobile', header: 'Di động', type: 'code', width: 110 },
    { key: 'groupCode', header: `Nhóm ${abbr}`, width: 150, value: (p) => groupName(p.groupCode) },
    { key: 'contactName', header: 'Người đại diện', width: 150 },
    { key: 'companyAddress', header: 'Địa chỉ cty', width: 220 },
    { key: 'taxCode', header: 'MST', type: 'code', width: 120 },
    { key: 'fax', header: 'Fax', type: 'code', width: 100 },
    { key: 'email', header: 'Email', width: 170 },
    { key: 'website', header: 'Website', width: 150 },
    { key: 'position', header: 'Chức vụ', width: 120 },
    { key: 'createdAt', header: `Ngày tạo ${abbr}`, type: 'date', width: 100 },
    { key: 'isActive', header: 'Theo dõi', type: 'check', width: 70 },
    { key: 'managerCode', header: 'Người QL', width: 150, value: (p) => empName(p.managerCode) },
    { key: 'branchCode', header: 'Chi nhánh QL', type: 'code', width: 120 },
    { key: 'note', header: 'Ghi chú', width: 180 },
    { key: 'shortName', header: 'Tên viết tắt', width: 120 },
    { key: 'companyName', header: 'Tên công ty', width: 220 },
    { key: 'bankAccountNo', header: 'Tài khoản NH', type: 'code', width: 130 },
    { key: 'bankAccountHolder', header: 'Chủ TK', width: 160 },
    { key: 'bankName', header: 'Mở tại', width: 180 },
    { key: 'creditLimit', header: 'Giới hạn nợ', type: 'money', width: 120 },
    { key: 'paymentTermDays', header: 'Giới hạn ngày nợ', type: 'number', width: 110 },
    { key: 'maxOpenDocs', header: 'Giới hạn số phiếu nợ', type: 'number', width: 130 },
    { key: 'createdBy', header: 'Người tạo', width: 120 },
    // Vai trò: hiện rõ đối tượng vừa là NCC vừa là khách hàng (cùng một mã nằm ở cả hai danh sách).
    { key: 'kind', header: 'Vai trò', width: 170, value: (p) => [KIND[p.kind] ?? p.kind, ...(p.alsoKinds ?? []).map((k) => KIND[k] ?? k)].join(' + ') },
  ];

  return (
    <>
      <PageHeader title={screen?.title ?? 'Đối tượng'} code={screen?.code ?? 'DM03'} subtitle={screen?.subtitle ?? 'Khách hàng, nhà cung cấp, nhân viên, đơn vị nội bộ'} helpKey="doi-tuong" />
      <Card>
                  <CatalogToolbar
                    canWrite={canWrite}
                    hasSelection={Boolean(sel)}
                    busy={del.isPending}
                    onAdd={() => setEditing({ isNew: true, kind: fixedKind ?? sel?.kind ?? 'customer', isActive: true, groupCode: sel?.groupCode ?? null })}
                    onEdit={() => sel && setEditing(sel)}
                    onDelete={() => { if (sel && window.confirm(`Bạn có chắc chắn muốn xoá đối tượng ${sel.code} - ${sel.name}?`)) del.mutate(sel.code); }}
                    onRefresh={() => q.refetch()}
                    onExport={() => exportRef.current?.()}
                    extra={
                      <>
                        <span className="spacer" />
                        <form className="row" style={{ gap: 4 }} onSubmit={(e) => { e.preventDefault(); setApplied(search.trim()); setPage(1); }}>
                          <input className="input" style={{ width: 230, height: 30 }} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Tìm nhanh: mã, tên, MST, điện thoại" />
                          <Button size="sm" type="submit">Tìm</Button>
                        </form>
                        <ListPicker className="input w-md" items={[{ code: '-', name: '(Chưa có nhóm)' }, ...groupChoices.map((g) => ({ code: g.code, name: g.name }))]} value={f.groupCode} onChange={(groupCode) => set({ groupCode })} placeholder="Tất cả nhóm" />
                        {!fixedKind && (
                          <select className="select input" style={{ height: 30 }} value={f.kind} onChange={(e) => set({ kind: e.target.value })}>
                            <option value="">Mọi loại</option>{Object.entries(KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                          </select>
                        )}
                        <select className="select input" style={{ height: 30 }} value={f.status} onChange={(e) => set({ status: e.target.value })}>
                          <option value="all">Tất cả</option><option value="active">Đang theo dõi</option><option value="inactive">Đã khoá</option>
                        </select>
                      </>
                    }
                  />
                  <ErrorBox error={q.error ? errorText(q.error) : del.error ? errorText(del.error) : null} />
                  {q.isLoading ? <Loading /> : (
                    <DataGrid
                      storageKey={`${(screen?.code ?? 'DM03').toLowerCase()}-v2`}
                      exportName={screen ? { customer: 'khach-hang', supplier: 'nha-cung-cap' }[fixedKind!] : 'doi-tuong'}
                      groupable
                      exportRef={exportRef}
                      rows={q.data?.data ?? []}
                      rowKey={(p) => p.code}
                      onSelect={setSel}
                      onRowDoubleClick={(p) => canWrite && setEditing(p)}
                      rowClassName={(p) => (p.isActive ? '' : 'muted')}
                      footerLabel={false}
                      note="tìm nhanh, lọc ở trên tải lại từ máy chủ"
                      columns={columns}
                    />
                  )}
                </Card>
      {editing && <PartnerForm value={editing} groups={groups.data ?? []} employees={employees.data ?? []} onClose={() => setEditing(null)} />}
    </>
  );
}
