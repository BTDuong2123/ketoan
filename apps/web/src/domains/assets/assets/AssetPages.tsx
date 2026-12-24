/**
 * Tài sản cố định, công cụ dụng cụ, chi phí trả trước:
 *   AssetsPage           danh sách thẻ + thêm / sửa / ghi giảm / nhập từ Excel (ACC28, ACC30 TSCĐ; ACC22 CCDC; ACC23 chi phí trả trước)
 *   AssetCategoriesPage  loại tài sản (ACC37)
 *   AssetEventsPage      đánh giá lại (ACC32), điều chuyển (ACC33), kiểm kê (ACC35)
 *   DepreciationPage     tính khấu hao, phân bổ trong tháng, sửa tay số trích (ACC31)
 *   AssetRegisterPage    sổ tài sản / bảng tính khấu hao, phân bổ (ACC29, ACC27, ACC42, ACC85)
 * In (assetPrint.tsx): thẻ TSCĐ S23-DN / thẻ CCDC / thẻ chi phí trả trước, biên bản thanh lý 02-TSCĐ — tích nhiều thẻ ở
 * danh sách, hoặc nút In trong hộp thẻ.
 */
import { useState } from 'react';
import { Plus, Upload } from 'lucide-react';
import { errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { PageHeader } from '@/components/PageHeader';
import { Empty, ErrorBox, Loading, Card, Button } from '@/components/ui';
import { DataGrid, type Column } from '@/components/DataGrid';
import { PrintButton } from '@/components/print';
import { assetTemplates, loadAssetCards } from './assetPrint';
import { type AssetKind, type Asset, useAssets, STATUS_LABEL } from './assets-common';
import { AssetForm } from './AssetForm';
import { ImportDialog } from './AssetDialogs';

export { type AssetKind } from './assets-common';
export { AssetCategoriesPage } from './AssetCategoriesPage';
export { AssetEventsPage } from './AssetEventsPage';
export { DepreciationPage } from './DepreciationPage';
export { AssetRegisterPage, type RegisterPreset } from './AssetRegisterPage';

const META: Record<AssetKind, { title: string; code: string; subtitle: string; credit: string }> = {
  fixed_asset: { title: 'Tài sản cố định', code: 'ACC28', subtitle: 'Thẻ tài sản cố định: nguyên giá, thời gian khấu hao, khấu hao luỹ kế, phân bổ chi phí, ghi giảm', credit: 'TK hao mòn' },
  tool: { title: 'Công cụ dụng cụ', code: 'ACC22', subtitle: 'Công cụ dụng cụ đã xuất dùng, phân bổ dần vào chi phí theo số tháng', credit: 'TK chờ phân bổ' },
  prepaid: { title: 'Chi phí trả trước', code: 'ACC23', subtitle: 'Khoản đã trả trước (thuê nhà, bảo hiểm, phần mềm…) phân bổ dần theo số tháng', credit: 'TK chờ phân bổ' },
};

/* ------------------------------------------------------------------ Danh sách thẻ */
export function AssetsPage({ kind, decrease = false }: { kind: AssetKind; decrease?: boolean }) {
  const meta = decrease
    ? { ...META[kind], title: 'Giảm tài sản cố định', code: 'ACC30', subtitle: 'Thanh lý, nhượng bán, mất mát: chọn tài sản, ghi ngày ghi giảm; khấu hao trích tới hết ngày trước ngày đó' }
    : META[kind];
  const { can } = useAuth();
  const [editing, setEditing] = useState<Partial<Asset> & { isNew?: boolean } | null>(null);
  const [importing, setImporting] = useState(false);
  const [showDisposed, setShowDisposed] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const q = useAssets(kind);
  const rows = (q.data ?? []).filter((r) => !decrease || (showDisposed ? r.status === 'disposed' : r.status !== 'disposed'));
  const picked = rows.filter((r) => selected.has(r.code));
  return (
    <>
      <PageHeader title={meta.title} code={meta.code} subtitle={meta.subtitle} helpKey="assets"
        actions={decrease ? undefined : can('catalog:write') ? <>
          <Button onClick={() => setImporting(true)}><Upload size={16} /> Nhập từ Excel</Button>
          <Button variant="primary" onClick={() => setEditing({ isNew: true, kind, status: 'in_use', quantity: 1, allocations: [] })}><Plus size={16} /> Thêm</Button>
        </> : undefined} />
      <Card>
                  {decrease && (
                    <div className="filters">
                      <label className="checkbox"><input type="radio" checked={!showDisposed} onChange={() => setShowDisposed(false)} /> Tài sản đang dùng (chọn để ghi giảm)</label>
                      <label className="checkbox"><input type="radio" checked={showDisposed} onChange={() => setShowDisposed(true)} /> Tài sản đã ghi giảm</label>
                    </div>
                  )}
                  <div className="voucher-form-toolbar">
                    <PrintButton bare screen={meta.code} templates={assetTemplates(kind, decrease ? 'first' : false)} disabled={!picked.length} label={picked.length ? `In ${picked.length} thẻ đã chọn` : 'In (tích chọn thẻ)'} getDocs={() => loadAssetCards(picked)} />
                  </div>
                  <div className="card-body" style={{ paddingTop: 10, paddingBottom: 6 }}>
                    <p className="muted" style={{ margin: 0 }}>
                      {decrease
                        ? 'Bấm vào tài sản, đổi Trạng thái thành "Đã ghi giảm" và ghi Ngày ghi giảm, rồi Ghi. Sau đó lập phiếu kế toán ghi giảm: Nợ 2141 (hao mòn luỹ kế), Nợ 811 (giá trị còn lại) / Có 211x; thu tiền thanh lý (nếu có): Nợ 111, 112 / Có 711, 33311.'
                        : kind === 'fixed_asset'
                        ? 'Ghi tăng tài sản (Nợ 211x, 1331 / Có 331, 112…) lập bằng phiếu kế toán hoặc phiếu chi; thẻ ở đây dùng để trích khấu hao hằng tháng. Thanh lý, nhượng bán: sửa thẻ, chọn "Đã ghi giảm" kèm ngày, rồi lập phiếu kế toán ghi giảm (Nợ 2141, Nợ 811 / Có 211x). Đánh giá lại, điều chuyển, kiểm kê: mở thẻ, phần Lịch sử.'
                        : 'Xuất công cụ dụng cụ dùng hoặc trả trước (Nợ 242x / Có 153, 111, 331…) lập bằng phiếu; thẻ ở đây dùng để phân bổ dần vào chi phí hằng tháng. Phân bổ tới 12 tháng dùng 2421x, trên 12 tháng dùng 2422x.'}
                    </p>
                  </div>
                  <ErrorBox error={q.error ? errorText(q.error) : null} />
                  {q.isLoading ? <Loading /> : rows.length === 0 ? <Empty text={decrease ? 'Không có tài sản nào' : 'Chưa có thẻ nào. Bấm Thêm, hoặc Nhập từ Excel để chuyển cả danh sách tài sản sang.'} /> : (
                    <DataGrid
                      storageKey={`assets-${kind}${decrease ? '-giam' : ''}`}
                      rows={rows}
                      rowKey={(r) => r.code}
                      onRowClick={(r) => setEditing(r)}
                      columns={[
                        {
                          key: 'pick', noFilter: true, noSort: true, width: 46, value: () => '',
                          header: <label className="checkbox" title="Chọn tất cả"><input type="checkbox" checked={rows.length > 0 && rows.every((r) => selected.has(r.code))} onChange={(e) => setSelected(e.target.checked ? new Set(rows.map((r) => r.code)) : new Set())} /> Chọn</label>,
                          render: (r) => <input type="checkbox" checked={selected.has(r.code)} onClick={(e) => e.stopPropagation()} onChange={(e) => setSelected((s) => { const n = new Set(s); if (e.target.checked) n.add(r.code); else n.delete(r.code); return n; })} />,
                        },
                        { key: 'code', header: 'Mã', type: 'code' },
                        { key: 'name', header: 'Tên' },
                        { key: 'categoryName', header: 'Loại' },
                        { key: 'branchCode', header: 'Chi nhánh', type: 'code' },
                        { key: 'startDate', header: 'Bắt đầu trích', type: 'date' },
                        { key: 'usefulLifeMonths', header: 'Số tháng', type: 'number' },
                        { key: 'currentCost', header: 'Nguyên giá', type: 'money', sum: true },
                        { key: 'accumulated', header: kind === 'fixed_asset' ? 'Hao mòn luỹ kế' : 'Đã phân bổ', type: 'money', sum: true },
                        { key: 'remaining', header: 'Còn lại', type: 'money', sum: true },
                        ...(decrease ? [{ key: 'disposedDate', header: 'Ngày ghi giảm', type: 'date' } as Column<Asset>] : []),
                        { key: 'lastPeriod', header: 'Trích tới tháng', type: 'code' },
                        { key: 'expenseAccount', header: 'TK chi phí', type: 'code', value: (r) => (r.allocations.length ? r.allocations.map((l) => l.expenseAccount).join(', ') : r.expenseAccount) },
                        { key: 'depreciationAccount', header: meta.credit, type: 'code' },
                        { key: 'status', header: 'Trạng thái', value: (r) => STATUS_LABEL[r.status] ?? r.status, render: (r) => <span className={`badge ${r.status === 'in_use' ? 'badge-ok' : 'badge-gray'}`}>{STATUS_LABEL[r.status] ?? r.status}</span> },
                      ] satisfies Column<Asset>[]}
                    />
                  )}
                </Card>
      {editing && <AssetForm value={editing} kind={kind} printScreen={meta.code} onClose={() => setEditing(null)} />}
      {importing && <ImportDialog onClose={() => setImporting(false)} />}
    </>
  );
}
