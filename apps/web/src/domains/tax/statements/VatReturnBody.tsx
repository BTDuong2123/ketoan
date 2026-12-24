/** Thân tờ khai GTGT. */
import { errorText } from '@/lib/api';
import { date, money } from '@/lib/format';
import { Empty, ErrorBox, Loading, Money, Alert, Card, Tab, Tabs, Badge } from '@/components/ui';
import { DataGrid, type Column } from '@/components/DataGrid';
import { TaxSupplementTable } from './VatSupplement';
import type { UseMutationResult, UseQueryResult } from '@tanstack/react-query';
import type { SavedReturn, VatData } from './vat-return-common';

/** Thân tờ khai: các chỉ tiêu và nút lưu, nộp, bổ sung. */
export function VatReturnBody({ saved, d, f, setF, q, save, final, changed, recomputed, cell, tab, setTab, values }: {
  saved: UseQueryResult<SavedReturn[], Error>;
  d: VatData | undefined;
  f: { periodKind: "month" | "quarter"; year: number; period: number; branchCodes: string; };
  setF: React.Dispatch<React.SetStateAction<{ periodKind: "month" | "quarter"; year: number; period: number; branchCodes: string; }>>;
  q: UseQueryResult<VatData, Error>;
  save: UseMutationResult<unknown, Error, "draft" | "final", unknown>;
  final: boolean;
  changed: string[];
  recomputed: Record<string, number>;
  cell: (k?: string) => JSX.Element | null;
  tab: "phu-luc" | "purchases" | "tax-rates" | "general-ledger";
  setTab: React.Dispatch<React.SetStateAction<"phu-luc" | "purchases" | "tax-rates" | "general-ledger">>;
  values: Record<string, number>;
}) {
  return (
    <Card>
                        {saved.data && saved.data.length > 0 && (
                          <details className="card-body" style={{ paddingTop: 0, paddingBottom: 8 }} open={!d?.saved}>
                            <summary>Các tờ khai đã lưu ({saved.data.length}) — bấm một dòng để mở</summary>
                            <table className="grid" style={{ marginTop: 6, maxWidth: 980 }}>
                              <thead><tr><th>Kỳ</th><th>Phạm vi</th><th>Trạng thái</th><th className="num">Thuế đầu ra [35]</th><th className="num">Được khấu trừ [25]</th><th className="num">Phải nộp [40]</th><th className="num">Còn khấu trừ [43]</th><th>Lưu lúc</th></tr></thead>
                              <tbody>
                                {saved.data.map((s) => (
                                  <tr key={`${s.periodKind}-${s.year}-${s.period}-${s.scope}-${s.revision}`} className={`clickable ${s.periodKind === f.periodKind && s.year === f.year && s.period === f.period && s.scope === (f.branchCodes ? f.branchCodes.split(',').sort().join(',') : '') ? 'active' : ''}`}
                                    onClick={() => setF({ periodKind: s.periodKind, year: s.year, period: s.period, branchCodes: s.scope })}>
                                    <td>{s.label}{s.revision > 0 ? ` — bổ sung lần ${s.revision}` : ''}</td><td>{s.scope || 'Cả đơn vị'}</td>
                                    <td><span className={`badge ${s.status === 'final' ? 'badge-ok' : 'badge-gray'}`}>{s.status === 'final' ? 'Chính thức' : 'Nháp'}</span></td>
                                    <td className="num"><Money value={s.outputTax} /></td><td className="num"><Money value={s.deductible} /></td>
                                    <td className="num"><Money value={s.payable} /></td><td className="num"><Money value={s.carried} /></td>
                                    <td>{new Date(s.updatedAt).toLocaleString('vi-VN')}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </details>
                        )}
                        <ErrorBox error={q.error ? errorText(q.error) : save.error ? errorText(save.error) : null} />
                        {save.isSuccess && <Alert tone="ok" style={{ margin: 12 }}>Đã lưu tờ khai.</Alert>}
                        {q.isLoading || !d ? <Loading /> : (
                          <>
                            <div className="card-body" style={{ paddingTop: 8, paddingBottom: 8 }}>
                              <span>Kỳ tính thuế: <b>{d.label}</b> ({date(d.from)} – {date(d.to)})</span>
                              {d.saved ? <span className={`badge ${d.saved.status === 'final' ? 'badge-ok' : 'badge-gray'}`} style={{ marginLeft: 10 }}>{d.saved.status === 'final' ? (d.saved.revision > 0 ? `Đã khai bổ sung lần ${d.saved.revision}` : 'Đã lưu chính thức') : 'Bản nháp'}</span> : <Badge style={{ marginLeft: 10 }}>Chưa lưu</Badge>}
                              <span className="muted" style={{ marginLeft: 10 }}>Hạn nộp: {date(d.deadline)}</span>
                              {d.previous?.carried43 !== null && d.previous?.carried43 !== undefined && <span className="muted" style={{ marginLeft: 10 }}>Kỳ trước còn được khấu trừ chuyển sang [43]: {money(d.previous.carried43, { blankZero: false })}</span>}
                              <p className="muted" style={{ margin: '6px 0 0' }}>
                                Ô có khung là chỉ tiêu nhập tay. [25] để trống = [24] trừ thuế của hoá đơn đã đánh dấu không được khấu trừ ở màn Bổ sung thông tin thuế (ACC78).
                                Hoá đơn xếp vào kỳ theo kỳ kê khai chọn ở ACC78, không thì theo ngày hoá đơn.
                                Hàng giảm thuế còn 8% kê vào dòng 10% ([32], [33]) kèm phụ lục giảm thuế. Nộp tờ khai qua cổng thuế điện tử: nhập lại số hoặc nhập từ tệp Excel.
                              </p>
                            </div>
                            {final && changed.length > 0 && (
                              <Alert tone="warn" style={{ margin: '0 12px 8px' }}>
                                                              Hoá đơn của kỳ đã thay đổi sau khi lưu chính thức: chỉ tiêu {changed.map((k) => `[${k}] lưu ${money(d.saved!.values[k] ?? 0, { blankZero: false })} → tính lại ${money(recomputed[k] ?? 0, { blankZero: false })}`).join('; ')}.
                                                              Đã nộp tờ khai thì bấm "Lập tờ khai bổ sung"; chưa nộp thì bấm "Mở lại để sửa" rồi lưu lại.
                                                            </Alert>
                            )}
                            {final && <div className="muted" style={{ margin: '0 12px 8px' }}>Tờ khai đã lưu chính thức{d.saved?.updatedBy ? ` bởi ${d.saved.updatedBy}` : ''}{d.saved?.updatedAt ? ` lúc ${new Date(d.saved.updatedAt).toLocaleString('vi-VN')}` : ''}: số dưới đây là số đã lưu, không tự đổi theo hoá đơn.</div>}
                            {d.revisions.some((r) => r.supplement) && (
                              <details className="card-body" style={{ paddingTop: 0 }}>
                                <summary>Các lần khai bổ sung ({d.revisions.filter((r) => r.supplement).length})</summary>
                                {d.revisions.filter((r) => r.supplement).map((r) => <TaxSupplementTable key={r.revision} revision={r.revision} supplement={r.supplement!} />)}
                              </details>
                            )}
                            <div className="table-wrap">
                              <table className="grid vat-form">
                                <thead><tr><th style={{ width: 50 }}>STT</th><th>Chỉ tiêu</th><th style={{ width: 70 }}>Mã</th><th className="num" style={{ width: 190 }}>Giá trị HHDV (chưa thuế)</th><th style={{ width: 70 }}>Mã</th><th className="num" style={{ width: 190 }}>Thuế GTGT</th></tr></thead>
                                <tbody>
                                  {d.form.map((l, i) => (
                                    <tr key={i} className={l.bold ? 'bold' : ''}>
                                      <td>{l.seq}</td>
                                      <td>{l.name}</td>
                                      <td className="mono">{l.value ? `[${l.value}]` : ''}</td>
                                      <td className="num">{cell(l.value)}</td>
                                      <td className="mono">{l.tax ? `[${l.tax}]` : ''}</td>
                                      <td className="num">{cell(l.tax)}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                            <Tabs style={{ marginTop: 12 }}>
                                                        {([['phu-luc', `Phụ lục giảm thuế 8% (${d.reduced.rows.length})`], ['purchases', `Hoá đơn mua vào từ 5 triệu (${d.bigPurchases.length})`], ['tax-rates', 'Chi tiết theo thuế suất'], ['general-ledger', 'Đối chiếu sổ cái']] as const).map(([k, l]) => (
                                                          <Tab key={k} active={tab === k} onClick={() => setTab(k)}>{l}</Tab>
                                                        ))}
                                                      </Tabs>
                            {tab === 'phu-luc' && (d.reduced.rows.length ? (
                              <DataGrid storageKey="acc66-tax-reduction" rows={d.reduced.rows} rowKey={(r) => r.name} exportName="phu-luc-giam-thue-gtgt"
                                columns={[
                                  { key: 'name', header: 'Tên hàng hoá, dịch vụ' },
                                  { key: 'amount', header: 'Giá trị chưa thuế', type: 'money', sum: true },
                                  { key: 'rateBefore', header: 'Thuế suất quy định', value: () => '10%' },
                                  { key: 'rateAfter', header: 'Thuế suất sau giảm', value: () => '8%' },
                                  { key: 'tax', header: 'Thuế GTGT 8%', type: 'money', sum: true },
                                  { key: 'reducedTax', header: 'Thuế GTGT được giảm (2%)', type: 'money', sum: true, bold: true },
                                ] satisfies Column<VatData['reduced']['rows'][number]>[]} />
                            ) : <Empty text="Kỳ này không có hàng bán ra thuế suất 8%" />)}
                            {tab === 'purchases' && (d.bigPurchases.length ? (
                              <DataGrid storageKey="acc66-purchases" rows={d.bigPurchases} rowKey={(r, i) => `${r.serial}-${r.invoiceNo}-${i}`} exportName="hoa-don-mua-vao-tu-5-trieu"
                                note="cần chứng từ thanh toán không dùng tiền mặt mới được khấu trừ"
                                columns={[
                                  { key: 'date', header: 'Ngày HĐ', type: 'date' },
                                  { key: 'serial', header: 'Ký hiệu', type: 'code' },
                                  { key: 'invoiceNo', header: 'Số HĐ', type: 'code' },
                                  { key: 'seller', header: 'Người bán' },
                                  { key: 'taxCode', header: 'Mã số thuế', type: 'code' },
                                  { key: 'docNo', header: 'Số chứng từ', type: 'code' },
                                  { key: 'branchCode', header: 'Chi nhánh', type: 'code' },
                                  { key: 'total', header: 'Tổng thanh toán', type: 'money', sum: true },
                                  { key: 'tax', header: 'Thuế GTGT', type: 'money', sum: true },
                                ] satisfies Column<VatData['bigPurchases'][number]>[]} />
                            ) : <Empty text="Không có hoá đơn mua vào từ 5 triệu đồng trong kỳ" />)}
                            {tab === 'tax-rates' && (
                              <DataGrid storageKey="acc66-tax-rates" rows={d.breakdown} rowKey={(r, i) => `${r.direction}-${r.group}-${i}`} footerLabel={false}
                                columns={[
                                  { key: 'direction', header: 'Chiều', value: (r) => (r.direction === 'input' ? 'Mua vào' : 'Bán ra') },
                                  { key: 'group', header: 'Nhóm bảng kê', type: 'code' },
                                  { key: 'rate', header: 'Thuế suất', value: (r) => `${r.rate}%` },
                                  { key: 'invoices', header: 'Số hoá đơn', type: 'number' },
                                  { key: 'amount', header: 'Giá trị chưa thuế', type: 'money' },
                                  { key: 'tax', header: 'Thuế GTGT', type: 'money' },
                                  { key: 'line', header: 'Lên chỉ tiêu', type: 'code' },
                                ] satisfies Column<VatData['breakdown'][number]>[]} />
                            )}
                            {tab === 'general-ledger' && (
                              <div className="card-body">
                                <table className="grid" style={{ maxWidth: 760 }}>
                                  <thead><tr><th>So sánh với sổ kế toán</th><th className="num">Tờ khai</th><th className="num">Sổ cái</th><th className="num">Chênh lệch</th></tr></thead>
                                  <tbody>
                                    <tr><td>Thuế GTGT mua vào [24] — phát sinh Nợ 133</td><td className="num"><Money value={values['24'] ?? 0} blankZero={false} /></td><td className="num"><Money value={d.ledger.input} blankZero={false} /></td><td className="num"><Money value={(values['24'] ?? 0) - d.ledger.input} blankZero={false} /></td></tr>
                                    <tr><td>Thuế GTGT bán ra [28] — phát sinh Có 33311</td><td className="num"><Money value={values['28'] ?? 0} blankZero={false} /></td><td className="num"><Money value={d.ledger.output} blankZero={false} /></td><td className="num"><Money value={(values['28'] ?? 0) - d.ledger.output} blankZero={false} /></td></tr>
                                    <tr><td>Thuế còn được khấu trừ kỳ trước [22] — dư Nợ 133 đầu kỳ</td><td className="num"><Money value={values['22'] ?? 0} blankZero={false} /></td><td className="num"><Money value={d.ledger.carried} blankZero={false} /></td><td className="num"><Money value={(values['22'] ?? 0) - d.ledger.carried} blankZero={false} /></td></tr>
                                  </tbody>
                                </table>
                                <p className="muted">Chênh lệch thường do hoá đơn điều chỉnh, hoá đơn khai bổ sung kỳ khác, hoặc bút toán thuế nhập tay không kèm hoá đơn. Kiểm tra ở Bảng kê mua vào / bán ra (ACC64, ACC65).</p>
                              </div>
                            )}
                          </>
                        )}
                      </Card>
  );
}
