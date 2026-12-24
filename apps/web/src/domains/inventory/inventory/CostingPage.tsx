/** Tính giá vốn. */
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorText } from '@/lib/api';
import { money } from '@/lib/format';
import { PageHeader } from '@/components/PageHeader';
import { Empty, ErrorBox, Loading, Card, Field, Button } from '@/components/ui';
import { DataGrid } from '@/components/DataGrid';
import { ExcelImport, type ImportResult } from '@/components/ExcelImport';
import { PrintButton } from '@/components/print';
import { COST_TEMPLATES } from './print-templates/stock';
import { thisMonth } from './inventory-common';

/* ------------------------------------------------------------------ ACC49 */
interface CostRow { costGroup: string; costGroupName: string; sku: string; name: string; openingQty: number; openingValue: number; inQty: number; inValue: number; unitCost: number; outQty: number; closingQty: number; closingValue: number; giftQty?: number; costSource: 'computed' | 'import' }

interface CostingResult { period: string; monthsComputed: string[]; items: number; branches: { branchCode: string; status: 'posted' | 'empty'; docNo?: string; total: number; filled: number; filledTotal: number }[]; total: number; imported: { count: number; missing: string[]; missingCount: number } | null }

/**
 * Ô giá vốn trong tệp Excel → số. Ô số giữ nguyên (đủ số lẻ); ô chữ nhận cả "434442.8361", "434,442.84", "434.442,84".
 * Không đọc được thì null (bỏ dòng).
 */
function parseCost(v: string | number | undefined): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let t = String(v ?? '').replace(/\s/g, '');
  if (!t) return null;
  const dot = t.lastIndexOf('.');
  const comma = t.lastIndexOf(',');
  if (dot >= 0 && comma >= 0) t = dot > comma ? t.replace(/,/g, '') : t.replace(/\./g, '').replace(',', '.');
  else if (comma >= 0) t = /^-?\d+,\d{1,4}$/.test(t) ? t.replace(',', '.') : t.replace(/,/g, '');
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export function CostingPage() {
  const qc = useQueryClient();
  const [period, setPeriodState] = useState(thisMonth());
  const [search, setSearch] = useState('');
  // Khoảng ngày chứng từ được cập nhật giá vốn (trong tháng đang tính), đổi tháng thì về cả tháng.
  const monthEnd = (m: string) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).toISOString().slice(0, 10);
  const [range, setRange] = useState({ from: `${thisMonth()}-01`, to: monthEnd(thisMonth()) });
  const setPeriod = (m: string) => { setPeriodState(m); setRange({ from: `${m}-01`, to: monthEnd(m) }); };
  const wholeMonth = range.from === `${period}-01` && range.to === monthEnd(period);
  const costs = useQuery({ queryKey: ['inventory-costs', period, search], queryFn: () => api.get<CostRow[]>('/api/v1/inventory/costs', { period, search }) });
  const run = useMutation({
    mutationFn: (extra: { imported?: { sku: string; unitCost: number; name?: string }[]; clearImport?: boolean } = {}) => api.post<CostingResult>('/api/v1/inventory/costing', { period, ...range, ...extra }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['inventory-costs'] }),
  });
  const hasImport = (costs.data ?? []).some((r) => r.costSource === 'import');
  const monthText = `${period.slice(5)}/${period.slice(0, 4)}`;
  /** Nhập bảng giá vốn tháng từ Excel (Mã hàng, Tên hàng, Giá vốn) rồi tính giá vốn tháng đang chọn ngay. */
  const importCosts = async (rows: Record<string, string>[]): Promise<ImportResult> => {
    const items = rows.flatMap((r) => {
      const unitCost = parseCost(r.unitCost as string | number | undefined);
      return unitCost === null || unitCost < 0 ? [] : [{ sku: String(r.sku).trim(), unitCost, name: r.name ? String(r.name) : undefined }];
    });
    const res = await run.mutateAsync({ imported: items });
    const missing = res.imported?.missing ?? [];
    return {
      updated: res.imported?.count ?? 0,
      skipped: rows.length - items.length,
      errors: missing.length ? [`${res.imported!.missingCount} mã hàng có xuất trong tháng nhưng không có trong tệp — đang tính bình quân: ${missing.join(', ')}${res.imported!.missingCount > missing.length ? '…' : ''}`] : [],
    };
  };
  return (
    <>
      <PageHeader
        title="Tính giá vốn"
        code="ACC49"
        subtitle="Bình quân gia quyền theo tháng, chung cho các chi nhánh cùng đơn vị hạch toán; ghi sổ giá vốn hàng xuất"
        helpKey="costing"
        actions={
          <>
            <ExcelImport
              columns={[{ key: 'sku', header: 'Mã hàng' }, { key: 'name', header: 'Tên hàng' }, { key: 'unitCost', header: 'Giá vốn' }]}
              keyColumn="sku"
              raw
              disabled={run.isPending}
              buttonLabel={`Nhập giá vốn tháng ${monthText} từ Excel`}
              hint={<>Tệp cần cột <b>Mã hàng</b> và <b>Giá vốn</b> (Tên hàng để tham khảo). Mỗi mã một giá vốn cho mọi chi nhánh, hàng chính hay khuyến mãi như nhau; mã lặp nhiều dòng (tệp xuất từ thẻ kho) lấy giá khác 0 xuất hiện nhiều nhất. Bấm Ghi: thay toàn bộ giá đã nhập của tháng {monthText} rồi tính giá vốn và ghi phiếu giá vốn tháng của từng chi nhánh ngay.</>}
              onImport={importCosts}
            />
            <PrintButton small screen="ACC49" templates={COST_TEMPLATES} disabled={!costs.data?.length} getDocs={() => (costs.data?.length ? [{ period, rows: costs.data }] : [])} />
            {hasImport && <button className="btn btn-sm" disabled={run.isPending} onClick={() => window.confirm(`Bỏ toàn bộ giá vốn đã nhập từ Excel của tháng ${monthText} và tính lại bình quân cho mọi mã?`) && run.mutate({ clearImport: true })}>Bỏ giá đã nhập</button>}
            <Button variant="primary" disabled={run.isPending} onClick={() => run.mutate({})}>
                              {run.isPending ? 'Đang tính…' : `Tính giá vốn tháng ${monthText}${wholeMonth ? '' : ` (chứng từ ${range.from.slice(8)}–${range.to.slice(8)})`}`}
                            </Button>
          </>
        }
      />
      <Card>
                  <div className="filters">
                    <Field label="Tháng"><input type="month" className="input w-md" value={period} onChange={(e) => e.target.value && setPeriod(e.target.value)} /></Field>
                    <Field label="Mã hàng"><input className="input w-md" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Lọc theo mã hàng" /></Field>
                  </div>
                  <div className="card-body" style={{ paddingTop: 8, paddingBottom: 8 }}>
                    <p className="muted" style={{ margin: 0 }}>
                      Đơn giá = (giá trị tồn đầu + nhập mua − trả nhà cung cấp + điều chỉnh tăng + nhận từ đơn vị khác) ÷ (số lượng tương ứng).
                      Phiếu bán, hoàn, chuyển kho, điều chỉnh <b>không mang giá vốn</b>: tính giá vốn (tự tính hay nhập Excel) sinh
                      <b>một phiếu "Giá vốn hàng xuất" cho mỗi chi nhánh</b> (ngày cuối tháng, số GV tháng/năm mã chi nhánh) liệt kê từng mã hàng
                      với số tiền = số lượng × đơn giá; tính lại thì phiếu cũ được đảo và ghi phiếu mới.
                      Giai đoạn chạy song song: bấm <b>Nhập giá vốn từ Excel</b> với bảng giá vốn tháng lấy từ phần mềm kế toán đang dùng — mã có trong tệp
                      dùng đúng giá đó (cột Nguồn giá: Nhập Excel), mã không có thì tính bình quân; tính lại tháng đó vẫn giữ giá đã nhập.
                      <b> Tính giá vốn trước, rồi mới kết chuyển lãi lỗ.</b>
                    </p>
                  </div>
                  <ErrorBox error={run.error ? errorText(run.error) : costs.error ? errorText(costs.error) : null} />
                  {run.data && (
                    <div className="card-body">
                      <div>
                        Đã tính tháng {run.data.monthsComputed.join(', ')} · {run.data.items} mặt hàng{run.data.imported ? ` · ${run.data.imported.count} mã theo giá nhập Excel` : ''} · giá vốn ghi sổ <b>{money(run.data.total)}</b>
                        {run.data.branches.length > 0 && <span className="muted"> ({run.data.branches.map((b) => `${b.branchCode}: ${money(b.total)}${b.docNo ? ` (${b.docNo})` : ''}`).join('; ')})</span>}
                      </div>
                    </div>
                  )}
                  {costs.isLoading ? <Loading /> : !costs.data?.length ? <Empty text="Tháng này chưa tính giá vốn" /> : (
                    <DataGrid
                      storageKey="acc49"
                      rows={costs.data}
                      rowKey={(r) => `${r.costGroup}-${r.sku}`}
                      columns={[
                        { key: 'costGroup', header: 'Đơn vị hạch toán', type: 'code' },
                        { key: 'sku', header: 'Mã hàng', type: 'code' },
                        { key: 'name', header: 'Tên hàng' },
                        { key: 'openingQty', header: 'Số lượng', band: 'Tồn đầu', type: 'qty', sum: true },
                        { key: 'openingValue', header: 'Giá trị', band: 'Tồn đầu', type: 'money', sum: true },
                        { key: 'inQty', header: 'Số lượng', band: 'Nhập tính giá', type: 'qty', sum: true },
                        { key: 'inValue', header: 'Giá trị', band: 'Nhập tính giá', type: 'money', sum: true },
                        { key: 'unitCost', header: 'Đơn giá vốn', type: 'money', render: (r) => r.unitCost.toLocaleString('vi-VN', { maximumFractionDigits: 4 }) },
                        { key: 'costSource', header: 'Nguồn giá', value: (r) => (r.costSource === 'import' ? 'Nhập Excel' : 'Tính bình quân') },
                        { key: 'outQty', header: 'Xuất', type: 'qty', sum: true },
                        { key: 'closingQty', header: 'Số lượng', band: 'Tồn cuối', type: 'qty', sum: true },
                        { key: 'closingValue', header: 'Giá trị', band: 'Tồn cuối', type: 'money', sum: true },
                        { key: 'giftQty', header: 'Trong đó: quà giá 0', band: 'Tồn cuối', type: 'qty', sum: true, title: 'Quà khuyến mại người tiêu dùng nhận kèm phiếu mua: nằm trong số lượng tồn nhưng không có giá trị (tặng khách lấy từ phần này trước, giá vốn 0)' },
                      ]}
                    />
                  )}
                </Card>
    </>
  );
}
