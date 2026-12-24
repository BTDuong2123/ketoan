/**
 * Báo cáo năm và thuế:
 *   VatReturnPage   Tờ khai thuế GTGT mẫu 01/GTGT (ACC66) — lấy số từ sổ hoá đơn, nhập các chỉ tiêu tay, lưu theo kỳ
 *   NotesPage       Thuyết minh báo cáo tài chính B09-DN — phần số liệu và chính sách kế toán
 *   LongTermPage    Phân loại dài hạn cho Báo cáo tình hình tài chính (phần còn trên 12 tháng của phải thu, phải trả, vay)
 */
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { api, errorText } from '@/lib/api';
import { date, defaultTo, money } from '@/lib/format';
import { useAuth } from '@/lib/auth';
import { PageHeader } from '@/components/PageHeader';
import { ErrorBox, Loading, Button, Alert, Field, Card } from '@/components/ui';
import { AccountPicker, PartnerPicker } from '@/components/pickers';
import { PrintButton } from '@/components/print';
import { LONG_TERM_TEMPLATES } from '../print-templates/taxReport';

export { VatReturnPage } from './VatReturnPage';
export { NotesPage } from './NotesPage';

/* ------------------------------------------------------------------ Phân loại dài hạn */
interface LtRow { accountCode: string; accountName: string; partnerCode: string | null; partnerName: string | null; amount: number; note: string; balance: number; balanceSide: string; rule: string }

interface LtData { asOf: string; rows: LtRow[]; savedDates: { asOf: string; lines: number }[] }
interface Rule { prefix: string; label: string; asset: [string, string] | null; liability: [string, string] | null }
interface Draft { accountCode: string; partnerCode: string; amount: string; note: string }

export function LongTermPage() {
  const qc = useQueryClient();
  const { can } = useAuth();
  const [asOf, setAsOf] = useState(defaultTo());
  const q = useQuery({ queryKey: ['long-term', asOf], queryFn: () => api.get<LtData>('/api/v1/long-term-balances', { asOf }) });
  const rules = useQuery({ queryKey: ['long-term-rules'], queryFn: () => api.get<Rule[]>('/api/v1/long-term-balances/rules'), staleTime: Infinity });
  const [lines, setLines] = useState<Draft[]>([]);
  useEffect(() => { if (q.data) setLines(q.data.rows.map((r) => ({ accountCode: r.accountCode, partnerCode: r.partnerCode ?? '', amount: money(r.amount), note: r.note }))); }, [q.data]);
  const save = useMutation({
    mutationFn: () => api.put('/api/v1/long-term-balances', { asOf, lines: lines.filter((l) => l.accountCode).map((l) => ({ accountCode: l.accountCode, partnerCode: l.partnerCode || null, amount: Number(l.amount.replace(/[^\d]/g, '')), note: l.note })) }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['long-term'] }),
  });
  const setLine = (i: number, p: Partial<Draft>) => setLines((xs) => xs.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const info = (l: Draft) => q.data?.rows.find((r) => r.accountCode === l.accountCode && (r.partnerCode ?? '') === l.partnerCode);
  const readOnly = !can('documents:write');
  return (
    <>
      <PageHeader title="Phân loại dài hạn" code="B01D" subtitle="Phần còn trên 12 tháng của phải thu, phải trả, vay tại ngày lập Báo cáo tình hình tài chính" helpKey="long-term-classification"
        actions={<>
          <PrintButton screen="B01D" templates={LONG_TERM_TEMPLATES} disabled={!q.data}
            getDocs={() => [{ asOf, rows: lines.filter((l) => l.accountCode).map((l) => { const r = info(l); return { accountCode: l.accountCode, accountName: r?.accountName ?? '', partnerCode: l.partnerCode, partnerName: r?.partnerName ?? '', amount: Number(l.amount.replace(/[^\d]/g, '')), balance: r ? r.balance : null, balanceSide: r?.balanceSide ?? '', note: l.note }; }) }]} />
          {!readOnly && <Button variant="primary" disabled={save.isPending} onClick={() => save.mutate()}>Ghi</Button>}
        </>} />
      <Card>
                  <div className="filters">
                    <Field label="Ngày lập báo cáo"><input type="date" className="input w-md" value={asOf} onChange={(e) => e.target.value && setAsOf(e.target.value)} /></Field>
                    {q.data && q.data.savedDates.length > 0 && (
                      <Field label="Ngày đã khai">
                                              <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>{q.data.savedDates.map((s) => <button key={s.asOf} className={`btn btn-sm ${s.asOf === asOf ? 'btn-primary' : ''}`} onClick={() => setAsOf(s.asOf)}>{date(s.asOf)} ({s.lines})</button>)}</div>
                                            </Field>
                    )}
                  </div>
                  <div className="card-body" style={{ paddingTop: 6 }}>
                    <p className="muted" style={{ margin: 0 }}>
                      Số dư phải thu, phải trả, vay mặc định trình bày là <b>ngắn hạn</b>. Khai ở đây phần có thời hạn còn lại <b>trên 12 tháng</b> tính từ ngày lập báo cáo
                      (ví dụ khoản vay trả dần: phần gốc đến hạn sau 12 tháng). Báo cáo tình hình tài chính của đúng ngày này sẽ chuyển số sang chỉ tiêu dài hạn.
                      Khai cả ngày cuối năm trước để cột "Số đầu năm" cũng tách đúng. Chi phí chờ phân bổ (242) và vay dài hạn 34112 phần mềm tự tách, không cần khai.
                    </p>
                  </div>
                  <ErrorBox error={q.error ? errorText(q.error) : save.error ? errorText(save.error) : null} />
                  {save.isSuccess && <Alert tone="ok" style={{ margin: 12 }}>Đã ghi.</Alert>}
                  {q.isLoading ? <Loading /> : (
                    <div className="card-body">
                      <table className="grid voucher-lines">
                        <thead><tr><th style={{ width: 200 }}>Tài khoản</th><th style={{ width: 240 }}>Đối tượng (trống = cả tài khoản)</th><th className="num" style={{ width: 170 }}>Phần dài hạn</th><th className="num" style={{ width: 170 }}>Số dư thực tế</th><th>Ghi chú</th><th style={{ width: 36 }} /></tr></thead>
                        <tbody>
                          {lines.map((l, i) => {
                            const r = info(l);
                            return (
                              <tr key={i}>
                                <td><AccountPicker postingOnly value={l.accountCode} disabled={readOnly} onChange={(accountCode) => setLine(i, { accountCode })} /></td>
                                <td><PartnerPicker value={l.partnerCode} disabled={readOnly} onChange={(partnerCode) => setLine(i, { partnerCode })} placeholder="Tất cả" /></td>
                                <td><input className="input num" inputMode="numeric" value={l.amount} disabled={readOnly} onChange={(e) => setLine(i, { amount: e.target.value })} onBlur={() => setLine(i, { amount: l.amount ? money(Number(l.amount.replace(/[^\d]/g, ''))) : '' })} /></td>
                                <td className="num">{r ? <>{money(r.balance, { blankZero: false })} <span className="muted">dư {r.balanceSide}</span>{r.amount > r.balance && <div className="text-bad" style={{ fontSize: 12 }}>vượt số dư</div>}</> : <span className="muted">ghi để xem</span>}</td>
                                <td><input className="input" value={l.note} disabled={readOnly} onChange={(e) => setLine(i, { note: e.target.value })} placeholder="Ví dụ: hợp đồng vay số…, trả gốc từ…" /></td>
                                <td>{!readOnly && <Button variant="ghost" size="sm" title="Xoá dòng" onClick={() => setLines((xs) => xs.filter((_, j) => j !== i))}><Trash2 size={15} /></Button>}</td>
                              </tr>
                            );
                          })}
                          {lines.length === 0 && <tr><td colSpan={6} className="muted" style={{ padding: 12 }}>Chưa khai phần dài hạn nào cho ngày này — mọi số dư đang trình bày ngắn hạn.</td></tr>}
                        </tbody>
                      </table>
                      {!readOnly && <Button size="sm" style={{ marginTop: 8 }} onClick={() => setLines((xs) => [...xs, { accountCode: '', partnerCode: '', amount: '', note: '' }])}><Plus size={14} /> Thêm dòng</Button>}
                      {rules.data && (
                        <details style={{ marginTop: 16 }}>
                          <summary className="muted">Tài khoản khai được và chỉ tiêu B01 tương ứng</summary>
                          <table className="grid" style={{ marginTop: 8, maxWidth: 820 }}>
                            <thead><tr><th>Đầu tài khoản</th><th>Nội dung</th><th>Dư Nợ: ngắn hạn → dài hạn</th><th>Dư Có: ngắn hạn → dài hạn</th></tr></thead>
                            <tbody>{rules.data.map((r) => <tr key={r.prefix}><td className="mono">{r.prefix}</td><td>{r.label}</td><td className="mono">{r.asset ? `${r.asset[0]} → ${r.asset[1]}` : ''}</td><td className="mono">{r.liability ? `${r.liability[0]} → ${r.liability[1]}` : ''}</td></tr>)}</tbody>
                          </table>
                        </details>
                      )}
                    </div>
                  )}
                </Card>
    </>
  );
}
