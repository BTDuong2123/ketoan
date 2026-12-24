/** Thuyết minh báo cáo tài chính (B09). */
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { api, errorText } from '@/lib/api';
import { date, defaultTo } from '@/lib/format';
import { PageHeader } from '@/components/PageHeader';
import { FilterLayout } from '@/components/ReportPanel';
import { DateRange } from '@/components/filters';
import { ErrorBox, Loading, Money, Button, Card } from '@/components/ui';
import { PrintButton } from '@/components/print';
import { NOTES_TEMPLATES } from '../print-templates/taxReport';

/* ------------------------------------------------------------------ B09 thuyết minh */
interface NoteTable { key: string; title: string; columns: { key: string; label: string }[]; rows: { label: string; code?: string; values: Record<string, number> }[]; note?: string }

interface NotesData { from: string; to: string; company: { name: string; taxCode: string | null; address: string | null }; general: { title: string; items: string[] }[]; tables: NoteTable[] }

/** Lời văn thuyết minh theo chữ người dùng đã sửa trực tiếp trên màn (các mục đầu của .notes-b09, mỗi ý một <li>). */
function editedGeneral(general: NotesData['general']): NotesData['general'] {
  const secs = document.querySelectorAll('.notes-b09 > section');
  return general.map((s, i) => {
    const lis = secs[i]?.querySelectorAll('li');
    return { ...s, items: s.items.map((it, j) => lis?.[j]?.textContent ?? it) };
  });
}

export function NotesPage() {
  const [f, setF] = useState({ from: `${new Date().getFullYear()}-01-01`, to: defaultTo() });
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const q = useQuery({ queryKey: ['notes', f], queryFn: () => api.get<NotesData>('/api/v1/reports/notes', f) });
  const d = q.data;
  const exportAll = async () => {
    if (!d) return;
    const XLSX = await import('xlsx');
    const aoa: (string | number)[][] = [['THUYẾT MINH BÁO CÁO TÀI CHÍNH (Mẫu B09-DN)'], [d.company.name], [`Từ ${date(d.from)} đến ${date(d.to)}`], []];
    for (const s of d.general) { aoa.push([s.title]); for (const it of s.items) aoa.push(['', it]); aoa.push([]); }
    aoa.push(['V. THÔNG TIN BỔ SUNG CHO CÁC KHOẢN MỤC TRÌNH BÀY TRÊN BÁO CÁO TÀI CHÍNH'], []);
    for (const t of d.tables) {
      aoa.push([t.title]);
      aoa.push(['Khoản mục', 'Tài khoản', ...t.columns.map((c) => c.label)]);
      for (const r of t.rows) aoa.push([r.label, r.code ?? '', ...t.columns.map((c) => r.values[c.key] ?? 0)]);
      if (t.note) aoa.push(['', t.note]);
      aoa.push([]);
    }
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'B09-DN');
    XLSX.writeFile(wb, `thuyet-minh-bctc-${f.to}.xlsx`);
  };
  return (
    <>
      <PageHeader title="Thuyết minh báo cáo tài chính" code="B09" subtitle="Mẫu B09-DN (Thông tư 99/2025/TT-BTC) — chính sách kế toán và số liệu chi tiết cho các khoản mục" helpKey="financial-statement-notes"
        actions={<>
          <Button disabled={!d} onClick={() => void exportAll()}><Download size={16} /> Xuất Excel</Button>
        </>} />
      <FilterLayout
        print={<PrintButton screen="B09" templates={NOTES_TEMPLATES} disabled={!d} getDocs={() => (d ? [{ from: d.from, to: d.to, general: editedGeneral(d.general), tables: d.tables }] : [])} />}
        filters={
          <>
            <DateRange from={f.from} to={f.to} onChange={(from, to) => set({ from, to })} />
          </>
        }
      >
        <Card>
                        <ErrorBox error={q.error ? errorText(q.error) : null} />
                        {q.isLoading || !d ? <Loading /> : (
                          <div className="card-body notes-b09">
                            <p className="muted">Phần lời văn phần mềm soạn sẵn theo cách đang hạch toán — bấm vào đoạn chữ để sửa trước khi in. Phần sự kiện sau ngày kết thúc kỳ, bên liên quan, nợ tiềm tàng… kế toán tự bổ sung.</p>
                            {d.general.map((s) => (
                              <section key={s.title}>
                                <h3>{s.title}</h3>
                                <ul>{s.items.map((it, i) => <li key={i} contentEditable suppressContentEditableWarning>{it}</li>)}</ul>
                              </section>
                            ))}
                            <h3>V. Thông tin bổ sung cho các khoản mục trình bày trên báo cáo tài chính</h3>
                            {d.tables.map((t) => (
                              <section key={t.key} style={{ marginBottom: 18 }}>
                                <h4>{t.title}</h4>
                                {t.rows.length <= 1 && t.rows.every((r) => Object.values(r.values).every((v) => !v)) ? <p className="muted">Không có số liệu.</p> : (
                                  <div className="table-wrap" style={{ maxHeight: 'none' }}><table className="grid">
                                    <thead><tr><th>Khoản mục</th><th style={{ width: 90 }}>Tài khoản</th>{t.columns.map((c) => <th key={c.key} className="num" style={{ width: 150 }}>{c.label}</th>)}</tr></thead>
                                    <tbody>
                                      {t.rows.map((r, i) => (
                                        <tr key={i} className={r.label === 'Cộng' ? 'bold' : ''}>
                                          <td>{r.label}</td><td className="mono">{r.code}</td>
                                          {t.columns.map((c) => <td key={c.key} className="num"><Money value={r.values[c.key] ?? 0} bold={r.label === 'Cộng'} /></td>)}
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table></div>
                                )}
                                {t.note && <p className="muted" style={{ marginTop: 4 }}>{t.note}</p>}
                              </section>
                            ))}
                          </div>
                        )}
                      </Card>
      </FilterLayout>
    </>
  );
}
