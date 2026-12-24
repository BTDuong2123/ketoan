/**
 * Kiến trúc & Nghiệp vụ — "xương sống" của phần mềm cho người phát triển và kế toán cùng đọc:
 *   - Luồng dữ liệu: một chứng từ đi từ lúc nhận vào tới sổ cái, sổ hoá đơn, báo cáo; cờ trạng thái; hỏi gì đọc bảng nào; các luật bảo vệ sổ.
 *   - Ví dụ từng bước: một lần đổi trả (phiếu hoàn + phiếu bán + phiếu thu) đi qua từng bảng, rồi sửa phiếu.
 *   - Cấu trúc dữ liệu: đọc thật từ cơ sở dữ liệu (bảng, cột, chú thích, khoá ngoại, trigger), có giải thích tiếng Việt.
 *   - Thuật ngữ: từ kế toán ↔ bảng ↔ thư mục code.
 *   - Tài liệu: docs/business/*.md.
 * Bấm tên bảng ở bất cứ đâu để mở bảng đó trong tab Cấu trúc dữ liệu.
 */
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api, errorText } from '@/lib/api';
import { PageHeader } from '@/components/PageHeader';
import { ErrorBox, Loading, Tabs, Card } from '@/components/ui';
import type { SchemaDto } from './architecture-common';
import { FlowTab, ExampleTab } from './ArchitectureFlow';
import { SchemaTab } from './ArchitectureSchema';
import { TermsTab, DocsTab } from './ArchitectureTerms';

type Tab = 'flow' | 'examples' | 'cau-truc' | 'thuat-ngu' | 'documentation';

const TABS: { key: Tab; label: string }[] = [
  { key: 'flow', label: 'Luồng dữ liệu' },
  { key: 'examples', label: 'Ví dụ từng bước' },
  { key: 'cau-truc', label: 'Cấu trúc dữ liệu' },
  { key: 'thuat-ngu', label: 'Thuật ngữ ↔ bảng' },
  { key: 'documentation', label: 'Tài liệu nghiệp vụ' },
];

export function ArchitecturePage() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as Tab) || 'flow';
  const table = params.get('table') ?? '';
  const go = (next: { tab?: Tab; table?: string; doc?: string }) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) v ? p.set(k, v) : p.delete(k);
    setParams(p, { replace: true });
  };
  const openTable = (name: string) => go({ tab: 'cau-truc', table: name });

  const q = useQuery({ queryKey: ['system-schema'], queryFn: () => api.get<SchemaDto>('/api/v1/system/schema'), staleTime: 60_000 });

  return (
    <>
      <PageHeader title="Kiến trúc & Nghiệp vụ" code="TI10" subtitle="Xương sống của phần mềm: chứng từ đi đâu, ghi vào bảng nào, luật nào bảo vệ sổ cái" />
      <Card className="arch">
                  <Tabs>
                                  {TABS.map((t) => (
                                    <button key={t.key} className={`tab ${tab === t.key ? 'active' : ''}`} onClick={() => go({ tab: t.key })}>{t.label}</button>
                                  ))}
                                </Tabs>
                  <ErrorBox error={q.error ? errorText(q.error) : null} />
                  {tab === 'flow' && <FlowTab onTable={openTable} />}
                  {tab === 'examples' && <ExampleTab onTable={openTable} />}
                  {tab === 'cau-truc' && (q.isLoading ? <Loading /> : q.data ? <SchemaTab data={q.data} selected={table} onTable={openTable} /> : null)}
                  {tab === 'thuat-ngu' && <TermsTab onTable={openTable} />}
                  {tab === 'documentation' && <DocsTab current={params.get('doc') ?? ''} onDoc={(doc) => go({ doc })} />}
                </Card>
    </>
  );
}
