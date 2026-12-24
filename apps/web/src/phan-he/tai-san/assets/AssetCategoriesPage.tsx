/** Danh mục loại tài sản. */
import { useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { PageHeader } from '@/components/PageHeader';
import { ErrorBox, Field, Loading, Modal, useViewAgain, Card, Button } from '@/components/ui';
import { DataGrid, type Column } from '@/components/DataGrid';
import { CatalogToolbar } from '@/components/CatalogToolbar';
import { AccountPicker, ListPicker } from '@/components/pickers';
import { type Category, useCategories, type AssetKind, KIND_LABEL } from './assets-common';

/* ------------------------------------------------------------------ Loại tài sản */
export function AssetCategoriesPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const canWrite = can('catalog:write');
  const [editing, setEditing] = useState<Partial<Category> & { isNew?: boolean } | null>(null);
  const [sel, setSel] = useState<Category | null>(null);
  const exportRef = useRef<(() => void) | null>(null);
  const q = useCategories();
  const del = useMutation({ mutationFn: (code: string) => api.delete(`/api/v1/asset-categories/${encodeURIComponent(code)}`), onSuccess: () => { setSel(null); void qc.invalidateQueries({ queryKey: ['asset-categories'] }); } });
  return (
    <>
      <PageHeader title="Loại tài sản" code="ACC37" subtitle="Tài khoản và số tháng ngầm định khi thêm thẻ tài sản, công cụ dụng cụ, chi phí trả trước" helpKey="tai-san" />
      <Card>
                  <CatalogToolbar
                    canWrite={canWrite}
                    hasSelection={Boolean(sel)}
                    busy={del.isPending}
                    onAdd={() => setEditing({ isNew: true, kind: 'fixed_asset', isActive: true, parentCode: sel?.parentCode ?? null })}
                    onEdit={() => sel && setEditing(sel)}
                    onDelete={() => { if (sel && window.confirm(`Bạn có chắc chắn muốn xoá loại ${sel.code} - ${sel.name}?`)) del.mutate(sel.code); }}
                    onRefresh={() => q.refetch()}
                    onExport={() => exportRef.current?.()}
                  />
                  <ErrorBox error={q.error ? errorText(q.error) : del.error ? errorText(del.error) : null} />
                  {q.isLoading ? <Loading /> : (
                    <DataGrid storageKey="acc37-v2" exportName="loai-tai-san" groupable exportRef={exportRef} rows={q.data ?? []} rowKey={(r) => r.code}
                      onSelect={setSel} onRowDoubleClick={(r) => canWrite && setEditing(r)} rowClassName={(r) => (r.isActive ? '' : 'muted')} footerLabel={false}
                      columns={[
                        { key: 'code', header: 'Mã loại TS', type: 'code', width: 150 },
                        { key: 'name', header: 'Tên loại TS', width: 280 },
                        { key: 'assetAccount', header: 'Tài khoản nguyên giá', type: 'code', width: 150 },
                        { key: 'depreciationAccount', header: 'Tài khoản khấu hao', type: 'code', width: 140 },
                        { key: 'hidden', header: 'Ẩn', type: 'check', width: 50, value: (r) => !r.isActive },
                        { key: 'parentCode', header: 'Loại cha', type: 'code', width: 120 },
                        { key: 'kindLabel', header: 'Nhóm', width: 150, hidden: true },
                        { key: 'expenseAccount', header: 'TK chi phí', type: 'code', width: 100, hidden: true },
                        { key: 'usefulLifeMonths', header: 'Số tháng', type: 'number', width: 80, hidden: true },
                      ] satisfies Column<Category>[]} />
                  )}
                </Card>
      {editing && <CategoryForm value={editing} parents={q.data ?? []} onClose={() => setEditing(null)} />}
    </>
  );
}

function CategoryForm({ value, parents, onClose }: { value: Partial<Category> & { isNew?: boolean }; parents: Category[]; onClose: () => void }) {
  const qc = useQueryClient();
  const [v, setV] = useState(value);
  const set = (p: Partial<Category>) => setV((x) => ({ ...x, ...p }));
  const viewAgain = useViewAgain();
  const save = useMutation({
    mutationFn: () => {
      const body = { code: v.code, name: v.name, kind: v.kind, assetAccount: v.kind === 'fixed_asset' ? v.assetAccount || null : null, depreciationAccount: v.depreciationAccount, expenseAccount: v.expenseAccount, usefulLifeMonths: v.usefulLifeMonths || null, parentCode: v.parentCode || null, isActive: v.isActive ?? true };
      return value.isNew ? api.post('/api/v1/asset-categories', body) : api.patch(`/api/v1/asset-categories/${value.code}`, body);
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['asset-categories'] }); if (value.isNew) onClose(); else viewAgain[1](); },
  });
  const isGroup = !value.isNew && parents.some((p) => p.parentCode === value.code);
  return (
    <Modal viewAgain={viewAgain} viewFirst={!value.isNew} title="Loại tài sản" onClose={onClose}
      footer={<><Button variant="primary" disabled={save.isPending || !v.code || !v.name || !v.depreciationAccount || !v.expenseAccount} onClick={() => save.mutate()}>Ghi</Button><Button onClick={onClose}>Đóng</Button></>}>
      <Field label="Mã (*)"><input className="input mono" value={v.code ?? ''} disabled={!value.isNew} onChange={(e) => set({ code: e.target.value.trim() })} /></Field>
      <Field label="Tên" full><input className="input" value={v.name ?? ''} onChange={(e) => set({ name: e.target.value })} /></Field>
      <Field label="Loại cha"><ListPicker items={parents.filter((p) => p.code !== v.code).map((p) => ({ code: p.code, name: p.name }))} value={v.parentCode ?? ''} onChange={(parentCode) => set({ parentCode })} placeholder="Không" /></Field>
      <Field label=" "><label className="checkbox"><input type="checkbox" checked={v.isActive !== false} onChange={(e) => set({ isActive: e.target.checked })} /> Theo dõi</label></Field>
      {v.kind === 'fixed_asset' && <Field label="Tài khoản nguyên giá"><AccountPicker postingOnly={!isGroup} value={v.assetAccount ?? ''} onChange={(assetAccount) => set({ assetAccount })} /></Field>}
      <Field label={v.kind === 'fixed_asset' ? 'Tài khoản khấu hao' : 'Tài khoản chờ phân bổ'}><AccountPicker postingOnly={!isGroup} value={v.depreciationAccount ?? ''} onChange={(depreciationAccount) => set({ depreciationAccount })} /></Field>
      <Field label="Nhóm">
        <select className="select input" value={v.kind} onChange={(e) => set({ kind: e.target.value as AssetKind })}>
          {Object.entries(KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </Field>
      <Field label="Tài khoản chi phí"><AccountPicker postingOnly={!isGroup} value={v.expenseAccount ?? ''} onChange={(expenseAccount) => set({ expenseAccount })} /></Field>
      <Field label="Số tháng ngầm định"><input className="input num" inputMode="numeric" value={v.usefulLifeMonths ?? ''} onChange={(e) => set({ usefulLifeMonths: e.target.value ? Number(e.target.value.replace(/\D/g, '')) : null })} /></Field>
      <ErrorBox error={save.error ? errorText(save.error) : null} />
    </Modal>
  );
}
