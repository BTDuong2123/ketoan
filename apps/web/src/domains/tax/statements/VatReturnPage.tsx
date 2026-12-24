/** Tờ khai thuế GTGT (01/GTGT). */
import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { api } from '@/lib/api';
import { money } from '@/lib/format';
import { useAuth } from '@/lib/auth';
import { PageHeader } from '@/components/PageHeader';
import { FilterLayout } from '@/components/ReportPanel';
import { BranchSelect } from '@/components/filters';
import { Money, Button, Field } from '@/components/ui';
import { PrintButton } from '@/components/print';
import { VAT_RETURN_TEMPLATES } from '../print-templates/taxReport';
import { computeForm } from './vat-form';
import { SupplementDialog } from './VatSupplement';
import { type VatData, type Manual, type SavedReturn, MANUAL } from './vat-return-common';
import { VatReturnBody } from './VatReturnBody';

export { MANUAL, type Manual, type TaxSupplement } from './vat-return-common';

export function VatReturnPage() {
  const qc = useQueryClient();
  const { can } = useAuth();
  const now = new Date();
  const [f, setF] = useState({ periodKind: 'month' as 'month' | 'quarter', year: now.getFullYear(), period: now.getMonth() + 1, branchCodes: '' });
  const [tab, setTab] = useState<'phu-luc' | 'purchases' | 'tax-rates' | 'general-ledger'>('phu-luc');
  const [supplementing, setSupplementing] = useState(false);
  const q = useQuery({ queryKey: ['vat-return', f], queryFn: () => api.get<VatData>('/api/v1/vat-returns/build', f) });
  const d = q.data;
  const [manual, setManual] = useState<Manual>({});
  useEffect(() => { if (d) setManual(d.manual); }, [d]);
  // Đã lưu chính thức: hiện đúng số đã lưu (không tự tính lại theo hoá đơn), so với số tính lại để biết có cần khai bổ sung.
  const final = d?.saved?.status === 'final';
  const recomputed = useMemo(() => (d ? computeForm(d.auto, manual) : {}), [d, manual]);
  const values = final && d?.saved ? d.saved.values : recomputed;
  const changed = final && d ? ['24', '25', '28', '35', '36', '40', '43'].filter((k) => Math.round(recomputed[k] ?? 0) !== Math.round(d.saved!.values[k] ?? 0)) : [];
  const saved = useQuery({ queryKey: ['vat-returns'], queryFn: () => api.get<SavedReturn[]>('/api/v1/vat-returns') });
  const save = useMutation({
    mutationFn: (status: 'draft' | 'final') => api.put('/api/v1/vat-returns', { periodKind: f.periodKind, year: f.year, period: f.period, branchCodes: f.branchCodes ? f.branchCodes.split(',') : undefined, status, manual }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['vat-return'] }); void qc.invalidateQueries({ queryKey: ['vat-returns'] }); },
  });
  const editable = (k?: string) => Boolean(k && (MANUAL as readonly string[]).includes(k)) && can('documents:write') && !final;
  const cell = (k?: string) => {
    if (!k) return null;
    if (k === '21') return <input type="checkbox" checked={Boolean(manual['21'])} disabled={!editable(k)} onChange={(e) => setManual((m) => ({ ...m, '21': e.target.checked ? 1 : 0 }))} />;
    if (editable(k)) {
      const val = manual[k as keyof Manual];
      return (
        <input className="input num" style={{ width: 150 }} inputMode="numeric" value={val === undefined ? '' : money(val, { blankZero: false })}
          placeholder={k === '25' ? money(d?.auto['25'] ?? values['24'] ?? 0, { blankZero: false }) : '0'}
          onChange={(e) => { const s = e.target.value.replace(/[^\d-]/g, ''); setManual((m) => ({ ...m, [k]: s === '' ? undefined : Number(s) })); }} />
      );
    }
    return <Money value={values[k] ?? 0} blankZero={false} />;
  };
  const exportExcel = async () => {
    if (!d) return;
    const XLSX = await import('xlsx');
    const rows = [['TỜ KHAI THUẾ GIÁ TRỊ GIA TĂNG (Mẫu số 01/GTGT)'], [`Kỳ tính thuế: ${d.label}`], [], ['STT', 'Chỉ tiêu', 'Mã chỉ tiêu (giá trị)', 'Giá trị HHDV (chưa thuế)', 'Mã chỉ tiêu (thuế)', 'Thuế GTGT'],
      ...d.form.map((l) => [l.seq, l.name, l.value ? `[${l.value}]` : '', l.value ? values[l.value] ?? 0 : '', l.tax ? `[${l.tax}]` : '', l.tax ? values[l.tax] ?? 0 : ''])];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), '01-GTGT');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Tên hàng hoá, dịch vụ', 'Giá trị chưa thuế', 'Thuế suất quy định', 'Thuế suất sau giảm', 'Thuế GTGT được giảm'], ...d.reduced.rows.map((r) => [r.name, r.amount, '10%', '8%', r.reducedTax])]), 'Phu luc giam thue');
    XLSX.writeFile(wb, `to-khai-01-gtgt-${f.year}-${f.periodKind === 'month' ? 'T' : 'Q'}${f.period}.xlsx`);
  };
  const years = Array.from({ length: 6 }, (_, i) => now.getFullYear() - 3 + i);

  return (
    <>
      <PageHeader title="Tờ khai thuế GTGT" code="ACC66" subtitle="Mẫu 01/GTGT — phương pháp khấu trừ; số liệu lấy từ sổ hoá đơn mua vào, bán ra" helpKey="vat-return"
        actions={<>
          <Button disabled={!d} onClick={() => void exportExcel()}><Download size={16} /> Xuất Excel</Button>
          {can('documents:write') && !final && <Button disabled={!d || save.isPending} onClick={() => save.mutate('draft')}>Lưu nháp</Button>}
          {can('documents:write') && !final && <Button variant="primary" disabled={!d || save.isPending} onClick={() => save.mutate('final')}>Lưu chính thức</Button>}
          {can('documents:write') && final && changed.length > 0 && <Button variant="primary" onClick={() => setSupplementing(true)}>Lập tờ khai bổ sung</Button>}
          {can('documents:write') && final && <Button disabled={save.isPending} onClick={() => window.confirm('Mở lại tờ khai đã lưu chính thức để sửa? Chỉ dùng khi CHƯA nộp tờ khai này cho cơ quan thuế. Tờ khai chuyển về bản nháp, số được tính lại theo hoá đơn hiện tại.') && save.mutate('draft')}>Mở lại để sửa</Button>}
        </>} />
      <FilterLayout
        print={<PrintButton screen="ACC66" templates={VAT_RETURN_TEMPLATES} disabled={!d}
          getDocs={() => (d ? [{ label: d.label, from: d.from, to: d.to, branchCodes: f.branchCodes, status: d.saved?.status ?? null, revision: d.saved?.revision ?? 0, form: d.form, values, reduced: d.reduced }] : [])} />}
        filters={
          <>
            <Field label="Kỳ khai">
                              <select className="select input w-sm" value={f.periodKind} onChange={(e) => setF((x) => ({ ...x, periodKind: e.target.value as 'month' | 'quarter', period: 1 }))}>
                                <option value="month">Tháng</option><option value="quarter">Quý</option>
                              </select>
                            </Field>
            <Field label={f.periodKind === 'month' ? 'Tháng' : 'Quý'}>
                              <select className="select input w-sm" value={f.period} onChange={(e) => setF((x) => ({ ...x, period: Number(e.target.value) }))}>
                                {Array.from({ length: f.periodKind === 'month' ? 12 : 4 }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
                              </select>
                            </Field>
            <Field label="Năm">
                              <select className="select input w-sm" value={f.year} onChange={(e) => setF((x) => ({ ...x, year: Number(e.target.value) }))}>{years.map((y) => <option key={y} value={y}>{y}</option>)}</select>
                            </Field>
            <BranchSelect value={f.branchCodes} onChange={(branchCodes) => setF((x) => ({ ...x, branchCodes }))} label="Chi nhánh (trống = cả đơn vị)" />
          </>
        }
      >
        <VatReturnBody saved={saved} d={d} f={f} setF={setF} q={q} save={save} final={final} changed={changed} recomputed={recomputed} cell={cell} tab={tab} setTab={setTab} values={values} />
      </FilterLayout>
      {supplementing && d && <SupplementDialog f={f} manual={manual} label={d.label} onClose={() => setSupplementing(false)} onSaved={() => { setSupplementing(false); void qc.invalidateQueries({ queryKey: ['vat-return'] }); void qc.invalidateQueries({ queryKey: ['vat-returns'] }); }} />}
    </>
  );
}
