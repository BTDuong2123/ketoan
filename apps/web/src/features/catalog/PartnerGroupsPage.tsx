/** Danh mục nhóm đối tượng. */
import { useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { PageHeader } from '@/components/PageHeader';
import { ErrorBox, Field, Loading, Modal, useViewAgain, Alert, Button, Card } from '@/components/ui';
import { DataGrid, type Column } from '@/components/DataGrid';
import { CatalogToolbar } from '@/components/CatalogToolbar';
import { ListPicker } from '@/components/pickers';
import { useGroups, type Group, KIND } from './partners-common';

/** Danh mục nhóm đối tượng (DM08): Mã nhóm KH · Tên nhóm KH · Ghi chú. */
export function PartnerGroupsPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const canWrite = can('catalog:write');
  const groups = useGroups();
  const [editing, setEditing] = useState<(Partial<Group> & { isNew?: boolean }) | null>(null);
  const [sel, setSel] = useState<Group | null>(null);
  const exportRef = useRef<(() => void) | null>(null);
  const viewAgain = useViewAgain();
  const save = useMutation({
    mutationFn: (g: Partial<Group>) => api.put(`/api/v1/partner-groups/${encodeURIComponent(g.code ?? '')}`, { name: g.name ?? '', parentCode: g.parentCode || undefined, kind: g.kind ?? 'any', note: g.note ?? '', isActive: g.isActive ?? true }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['partner-groups'] }); if (editing?.isNew) setEditing(null); else viewAgain[1](); },
  });
  const del = useMutation({ mutationFn: (code: string) => api.delete(`/api/v1/partner-groups/${encodeURIComponent(code)}`), onSuccess: () => { setSel(null); void qc.invalidateQueries({ queryKey: ['partner-groups'] }); } });
  const e = editing;
  return (
    <>
      <PageHeader title="Nhóm đối tượng" code="DM08" subtitle="Nhóm khách hàng, nhà cung cấp dùng để lọc và gom báo cáo theo nhóm" helpKey="doi-tuong" />
      <Card>
                  <CatalogToolbar
                    canWrite={canWrite}
                    hasSelection={Boolean(sel)}
                    busy={del.isPending}
                    onAdd={() => setEditing({ isNew: true, kind: 'any', isActive: true })}
                    onEdit={() => sel && setEditing(sel)}
                    onDelete={() => { if (sel && window.confirm(`Bạn có chắc chắn muốn xoá nhóm ${sel.code} - ${sel.name}?`)) del.mutate(sel.code); }}
                    onRefresh={() => groups.refetch()}
                    onExport={() => exportRef.current?.()}
                  />
                  <ErrorBox error={groups.error ? errorText(groups.error) : del.error ? errorText(del.error) : null} />
                  {groups.isLoading ? <Loading /> : (
                    <DataGrid storageKey="dm08-v2" exportName="nhom-doi-tuong" groupable exportRef={exportRef} rows={groups.data ?? []} rowKey={(g) => g.code}
                      onSelect={setSel} onRowDoubleClick={(g) => canWrite && setEditing(g)} rowClassName={(g) => (g.isActive ? '' : 'muted')} footerLabel={false}
                      columns={[
                        { key: 'code', header: 'Mã nhóm KH', type: 'code', width: 120 },
                        { key: 'name', header: 'Tên nhóm KH', width: 300 },
                        { key: 'note', header: 'Ghi chú', width: 260 },
                        { key: 'parentCode', header: 'Nhóm cha', type: 'code', width: 100 },
                        { key: 'kind', header: 'Dùng cho', width: 110, value: (g) => (g.kind === 'any' ? 'Mọi loại' : KIND[g.kind] ?? g.kind) },
                        { key: 'partners', header: 'Số đối tượng', type: 'number', width: 100 },
                        { key: 'inactive', header: 'Ngừng dùng', type: 'check', width: 85, hidden: true, value: (g) => !g.isActive },
                      ] satisfies Column<Group>[]} />
                  )}
                </Card>
      {e && (
        <Modal viewAgain={viewAgain} viewFirst={!e.isNew} title="Nhóm khách hàng" onClose={() => setEditing(null)}
          footer={<><Button variant="primary" disabled={save.isPending || !e.code || !e.name} onClick={() => save.mutate(e)}>Ghi</Button><Button onClick={() => setEditing(null)}>Thoát</Button></>}>
          <Field label="Mã nhóm (*)"><input className="input mono" value={e.code ?? ''} disabled={!e.isNew} onChange={(ev) => setEditing({ ...e, code: ev.target.value.trim() })} autoFocus /></Field>
          <Field label="Nhóm khách hàng (*)"><input className="input" value={e.name ?? ''} onChange={(ev) => setEditing({ ...e, name: ev.target.value })} /></Field>
          <Field label="Mô tả" full><input className="input" value={e.note ?? ''} onChange={(ev) => setEditing({ ...e, note: ev.target.value })} /></Field>
          <Field label="Dùng cho">
            <select className="select input" value={e.kind} onChange={(ev) => setEditing({ ...e, kind: ev.target.value })}>
              <option value="any">Mọi loại</option>{Object.entries(KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </Field>
          <Field label="Nhóm cha"><ListPicker items={(groups.data ?? []).filter((g) => g.code !== e.code).map((g) => ({ code: g.code, name: g.name }))} value={e.parentCode ?? ''} onChange={(parentCode) => setEditing({ ...e, parentCode: parentCode || null })} placeholder="Không có" /></Field>
          <Field label=" "><label className="checkbox"><input type="checkbox" checked={e.isActive ?? true} onChange={(ev) => setEditing({ ...e, isActive: ev.target.checked })} /> Đang dùng</label></Field>
          {save.error && <Alert tone="bad" className="full">{errorText(save.error)}</Alert>}
        </Modal>
      )}
    </>
  );
}
