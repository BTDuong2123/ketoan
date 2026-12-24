/**
 * CƠ SỞ DỮ LIỆU MUA HÀNG (MH13) — trang cho dev mới học hệ thống và để thuyết trình thiết kế CSDL:
 *   Tóm tắt 1 phút (thuật ngữ ↔ bảng ↔ màn) · Sơ đồ · Ví dụ một phiếu (từng dòng ghi vào bảng nào) · Quy trình từng bước ·
 *   ĐVT & tồn kho · Bảng & cột (đọc THẲNG từ PostgreSQL; chế độ thuyết trình ẩn cột kỹ thuật) · JSON · 25 tình huống · Mở rộng.
 * Phần cấu trúc lấy từ /purchase/db-schema nên luôn khớp CSDL thật; phần quy trình / giải thích viết ở đây.
 */
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, errorText } from '@/lib/api';
import { PageHeader } from '@/components/PageHeader';
import { ErrorBox, Loading, Card, Tabs } from '@/components/ui';
import { P } from '../data';
import '../purchasing.css';
import './db-schema.css';
import type { Tab, Schema } from './database-common';
import { SchemaSummary, SchemaOverview, Examples } from './DatabaseOverview';
import { ProcessFlow, UnitsTab, Scenarios, Extensions } from './DatabaseProcess';
import { TablesTab, SampleJson } from './DatabaseTables';

const TABS: [Tab, string][] = [['schema-summary', '① Tóm tắt 1 phút'], ['overview', '② Sơ đồ & nguyên tắc'], ['examples', '③ Ví dụ một phiếu'], ['process', '④ Quy trình từng bước'], ['units', '⑤ ĐVT & tồn kho'], ['tables', '⑥ Bảng & cột'], ['json', '⑦ JSON'], ['scenarios', '⑧ 25 tình huống'], ['extensions', '⑨ Mở rộng & tối ưu']];

export function DatabasePage() {
  const [tab, setTab] = useState<Tab>('schema-summary');
  const [table, setTable] = useState('purchase_documents');
  const q = useQuery({ queryKey: ['purchasing', 'db-schema'], queryFn: () => api.get<Schema>(`${P}/db-schema`) });
  const open = (name: string) => { setTable(name); setTab('tables'); };
  return (
    <>
      <PageHeader title="Cơ sở dữ liệu mua hàng" code="MH13" helpKey="purchasing-database"
        subtitle="Thiết kế CSDL phân hệ Mua hàng: bảng nào, vì sao, quy trình ghi đọc từng bước, ĐVT quy về ĐVT nhỏ nhất, 25 tình huống — cấu trúc đọc thẳng từ CSDL thật" />
      <Card style={{ padding: '6px 12px' }}>
                  <Tabs style={{ margin: 0, flexWrap: 'wrap' }}>{TABS.map(([k, l]) => <button key={k} className={`tab ${tab === k ? 'active' : ''}`} onClick={() => setTab(k)}>{l}</button>)}</Tabs>
                </Card>
      <ErrorBox error={q.error ? errorText(q.error) : null} />
      {tab === 'schema-summary' && <SchemaSummary schema={q.data} onOpen={open} go={setTab} />}
      {tab === 'overview' && <SchemaOverview schema={q.data} onOpen={open} />}
      {tab === 'examples' && <Examples onOpen={open} />}
      {tab === 'process' && <ProcessFlow onOpen={open} />}
      {tab === 'units' && <UnitsTab onOpen={open} />}
      {tab === 'tables' && (q.isLoading ? <Loading /> : q.data ? <TablesTab schema={q.data} table={table} setTable={setTable} /> : null)}
      {tab === 'json' && <SampleJson />}
      {tab === 'scenarios' && <Scenarios onOpen={open} />}
      {tab === 'extensions' && <Extensions schema={q.data} />}
    </>
  );
}
