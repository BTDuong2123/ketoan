/** Kết chuyển: chốt năm. */
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useBranches } from '@/components/filters';
import { Empty, ErrorBox, Field, Money, Alert, Button } from '@/components/ui';
import { AccountPicker } from '@/components/pickers';

interface YearEndResult { branchCode: string; status: 'posted' | 'empty' | 'preview'; docNo?: string; lines: { account: string; balance: number }[]; total: number }

/** Đầu năm mới: chuyển số dư lợi nhuận năm nay (4212) đến 31/12 năm trước sang lợi nhuận năm trước (4211), ghi ngày 01/01. */
export function YearEndTab() {
  const qc = useQueryClient();
  const { can } = useAuth();
  const { data: branches = [] } = useBranches();
  const [f, setF] = useState({ year: new Date().getFullYear(), fromAccount: '4212', toAccount: '4211' });
  const [rows, setRows] = useState<YearEndResult[] | null>(null);
  const branchCodes = branches.filter((b) => b.isActive).map((b) => b.code);
  const call = (dryRun: boolean) => api.post<YearEndResult[]>('/api/v1/closing/year-end', { ...f, branchCodes, dryRun });
  const preview = useMutation({ mutationFn: () => call(true), onSuccess: setRows });
  const run = useMutation({ mutationFn: () => call(false), onSuccess: (d) => { setRows(d); void qc.invalidateQueries({ queryKey: ['closing-runs'] }); void qc.invalidateQueries({ queryKey: ['documents'] }); } });
  const change = (patch: Partial<typeof f>) => { setF((x) => ({ ...x, ...patch })); setRows(null); };
  const shown = rows?.filter((r) => r.lines.length || r.status === 'posted') ?? [];
  const isPreview = rows?.some((r) => r.status === 'preview');
  return (
    <>
      <div className="filters">
        <Field label="Năm mới"><input type="number" className="input" style={{ width: 100 }} value={f.year} onChange={(e) => change({ year: Number(e.target.value) })} /></Field>
        <Field label="TK lợi nhuận năm nay"><AccountPicker className="input mono" value={f.fromAccount} onChange={(fromAccount) => change({ fromAccount })} /></Field>
        <Field label="TK lợi nhuận năm trước"><AccountPicker postingOnly className="input mono" value={f.toAccount} onChange={(toAccount) => change({ toAccount })} /></Field>
        <Button disabled={!branchCodes.length || preview.isPending} onClick={() => preview.mutate()}>Xem trước</Button>
        {can('periods:lock') && (
          <Button variant="primary" disabled={!isPreview || run.isPending} title={isPreview ? '' : 'Bấm Xem trước để kiểm tra trước khi ghi sổ'} onClick={() => window.confirm(`Chuyển số dư ${f.fromAccount} đến 31/12/${f.year - 1} sang ${f.toAccount}, ghi ngày 01/01/${f.year}?`) && run.mutate()}>Kết chuyển</Button>
        )}
      </div>
      <div className="muted" style={{ padding: '0 16px 10px' }}>
        Làm một lần khi sang năm mới, sau khi đã kết chuyển lãi lỗ tháng 12 của năm {f.year - 1}. Chạy lại: bút toán cũ được đảo rồi ghi lại theo số mới. Huỷ: tích phiếu ở danh sách phiếu kết chuyển (kỳ LN năm {f.year - 1}) rồi bấm Xóa.
      </div>
      <ErrorBox error={preview.error ? errorText(preview.error) : run.error ? errorText(run.error) : null} />
      {rows && !isPreview && <Alert tone="ok" style={{ margin: 12 }}>Đã ghi sổ {rows.filter((r) => r.status === 'posted').length} chi nhánh; {rows.filter((r) => r.status === 'empty').length} chi nhánh không có số dư để chuyển.</Alert>}
      {rows && (shown.length === 0 ? <Empty text={`Không chi nhánh nào còn số dư ${f.fromAccount} đến 31/12/${f.year - 1}`} /> : (
        <div className="table-wrap">
          <table className="grid">
            <thead><tr><th>Chi nhánh</th><th>Tài khoản</th><th className="num">Lãi chuyển sang (dư Có)</th><th className="num">Lỗ chuyển sang (dư Nợ)</th><th>Số chứng từ</th></tr></thead>
            <tbody>
              {shown.flatMap((r) => r.lines.map((l) => (
                <tr key={`${r.branchCode}-${l.account}`}>
                  <td>{r.branchCode}</td><td className="mono">{l.account}</td>
                  <td className="num">{l.balance > 0 && <Money value={l.balance} />}</td><td className="num">{l.balance < 0 && <Money value={-l.balance} />}</td>
                  <td className="mono">{r.docNo ?? (r.status === 'preview' ? '(chưa ghi)' : '')}</td>
                </tr>
              )))}
            </tbody>
          </table>
        </div>
      ))}
    </>
  );
}
