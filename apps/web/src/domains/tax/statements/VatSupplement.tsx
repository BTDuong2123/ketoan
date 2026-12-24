/** Tờ khai GTGT: bảng giải trình khai bổ sung. */
import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { api, errorText } from '@/lib/api';
import { date, defaultTo } from '@/lib/format';
import { Empty, ErrorBox, Loading, Modal, Money, Button, Field } from '@/components/ui';
import type { TaxSupplement, Manual } from './VatReturnPage';

/** Bảng giải trình khai bổ sung (01/KHBS) của một lần bổ sung. */
export function TaxSupplementTable({ revision, supplement }: { revision: number; supplement: TaxSupplement }) {
  return (
    <div style={{ margin: '8px 0 12px' }}>
      {revision > 0 && <div className="field-title">Bổ sung lần {revision}</div>}
      <table className="grid" style={{ maxWidth: 980 }}>
        <thead><tr><th>Chỉ tiêu điều chỉnh</th><th>Mã</th><th className="num">Số đã kê khai</th><th className="num">Số điều chỉnh</th><th className="num">Chênh lệch</th></tr></thead>
        <tbody>
          {supplement.rows.map((r) => (
            <tr key={r.code}><td>{r.name}</td><td className="mono">[{r.code}]</td><td className="num"><Money value={r.declared} blankZero={false} /></td><td className="num"><Money value={r.adjusted} blankZero={false} /></td><td className="num"><Money value={r.diff} blankZero={false} bold /></td></tr>
          ))}
        </tbody>
      </table>
      <table className="grid" style={{ maxWidth: 980, marginTop: 6 }}>
        <tbody>
          <tr><td>Số thuế phải nộp tăng thêm</td><td className="num"><Money value={supplement.payableIncrease} blankZero={false} bold /></td></tr>
          <tr><td>Số thuế phải nộp giảm</td><td className="num"><Money value={supplement.payableDecrease} blankZero={false} /></td></tr>
          <tr><td>Thuế còn được khấu trừ chuyển kỳ sau [43] thay đổi</td><td className="num"><Money value={supplement.carriedDiff} blankZero={false} /></td></tr>
          <tr><td>Hạn nộp tờ khai lần đầu / ngày nộp tiền dự kiến</td><td className="num">{date(supplement.deadline)} / {date(supplement.payDate)}</td></tr>
          <tr><td>Số ngày chậm nộp (tỷ lệ {(supplement.lateRate * 100).toLocaleString('vi-VN')}%/ngày)</td><td className="num">{supplement.lateDays.toLocaleString('vi-VN')}</td></tr>
          <tr className="bold"><td>Tiền chậm nộp</td><td className="num"><Money value={supplement.lateInterest} blankZero={false} bold /></td></tr>
        </tbody>
      </table>
    </div>
  );
}

/** Lập tờ khai bổ sung: xem trước giải trình 01/KHBS và tiền chậm nộp theo ngày nộp dự kiến, rồi lưu. */
export function SupplementDialog({ f, manual, label, onClose, onSaved }: { f: { periodKind: 'month' | 'quarter'; year: number; period: number; branchCodes: string }; manual: Manual; label: string; onClose: () => void; onSaved: () => void }) {
  const [payDate, setPayDate] = useState(defaultTo());
  const body = { periodKind: f.periodKind, year: f.year, period: f.period, branchCodes: f.branchCodes ? f.branchCodes.split(',') : undefined, manual, payDate };
  const preview = useQuery({ queryKey: ['vat-supplement', body], queryFn: () => api.put<{ revision: number; supplement: TaxSupplement }>('/api/v1/vat-returns/supplement', { ...body, dryRun: true }) });
  const save = useMutation({ mutationFn: () => api.put('/api/v1/vat-returns/supplement', { ...body, dryRun: false }), onSuccess: onSaved });
  const p = preview.data;
  const exportExcel = async () => {
    if (!p) return;
    const XLSX = await import('xlsx');
    const k = p.supplement;
    const rows = [['BẢN GIẢI TRÌNH KHAI BỔ SUNG, ĐIỀU CHỈNH (Mẫu số 01/KHBS)'], [`Tờ khai 01/GTGT kỳ ${label} — bổ sung lần ${p.revision}`], [], ['STT', 'Chỉ tiêu điều chỉnh', 'Mã chỉ tiêu', 'Số đã kê khai', 'Số điều chỉnh', 'Chênh lệch'],
      ...k.rows.map((r, i) => [i + 1, r.name, `[${r.code}]`, r.declared, r.adjusted, r.diff]), [],
      ['Số thuế phải nộp tăng thêm', '', '', '', '', k.payableIncrease], ['Số thuế phải nộp giảm', '', '', '', '', k.payableDecrease],
      ['Số ngày chậm nộp', '', '', '', '', k.lateDays], ['Tiền chậm nộp', '', '', '', '', k.lateInterest]];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), '01-KHBS');
    XLSX.writeFile(wb, `01-khbs-${f.year}-${f.periodKind === 'month' ? 'T' : 'Q'}${f.period}-lan-${p.revision}.xlsx`);
  };
  return (
    <Modal wide title={`Lập tờ khai bổ sung — kỳ ${label}${p ? `, lần ${p.revision}` : ''}`} onClose={onClose}
      footer={<>
        <Button style={{ marginRight: 'auto' }} disabled={!p} onClick={() => void exportExcel()}><Download size={16} /> Xuất Excel 01/KHBS</Button>
        <Button onClick={onClose}>Đóng</Button>
        <Button variant="primary" disabled={!p || !p.supplement.rows.length || save.isPending} onClick={() => save.mutate()}>Lưu tờ khai bổ sung</Button>
      </>}>
      <div className="full muted">
        Số điều chỉnh là tờ khai tính lại theo sổ hoá đơn hiện tại (kèm các ô nhập tay đang có trên màn). Tờ khai lần đầu và các lần bổ sung trước vẫn được giữ nguyên.
        Tiền chậm nộp = số thuế tăng thêm × 0,03% × số ngày, tính từ ngày kế tiếp hạn nộp đến ngày liền trước ngày nộp tiền.
      </div>
      <Field label="Ngày dự kiến nộp tiền">
                  <input type="date" className="input" value={payDate} onChange={(e) => setPayDate(e.target.value || defaultTo())} />
                </Field>
      <div className="full">
        <ErrorBox error={preview.error ? errorText(preview.error) : save.error ? errorText(save.error) : null} />
        {preview.isLoading ? <Loading /> : p && (p.supplement.rows.length ? <TaxSupplementTable revision={0} supplement={p.supplement} /> : <Empty text="Số tính lại không khác tờ khai đã nộp: không cần khai bổ sung" />)}
        {p && p.supplement.lateInterest > 0 && <p className="muted">Hạn nộp rơi vào ngày nghỉ lễ thì lùi sang ngày làm việc kế tiếp: kiểm tra lại số ngày chậm nộp trước khi nộp.</p>}
      </div>
    </Modal>
  );
}
