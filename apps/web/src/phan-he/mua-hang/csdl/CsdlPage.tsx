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
import { P } from '../du-lieu';
import '../mua-hang.css';
import './csdl.css';
import type { Tab, Schema } from './csdl-chung';
import { TomTat, TongQuan, ViDu } from './TongQuanCsdl';
import { QuyTrinh, Dvt, TinhHuong, MoRong } from './QuyTrinhCsdl';
import { Bang, JsonMau } from './BangCsdl';

const TABS: [Tab, string][] = [['tom-tat', '① Tóm tắt 1 phút'], ['tong-quan', '② Sơ đồ & nguyên tắc'], ['vi-du', '③ Ví dụ một phiếu'], ['quy-trinh', '④ Quy trình từng bước'], ['dvt', '⑤ ĐVT & tồn kho'], ['bang', '⑥ Bảng & cột'], ['json', '⑦ JSON'], ['tinh-huong', '⑧ 25 tình huống'], ['mo-rong', '⑨ Mở rộng & tối ưu']];

export function CsdlPage() {
  const [tab, setTab] = useState<Tab>('tom-tat');
  const [table, setTable] = useState('purchase_documents');
  const q = useQuery({ queryKey: ['mua-hang', 'db-schema'], queryFn: () => api.get<Schema>(`${P}/db-schema`) });
  const open = (name: string) => { setTable(name); setTab('bang'); };
  return (
    <>
      <PageHeader title="Cơ sở dữ liệu mua hàng" code="MH13" helpKey="mua-hang-csdl"
        subtitle="Thiết kế CSDL phân hệ Mua hàng: bảng nào, vì sao, quy trình ghi đọc từng bước, ĐVT quy về ĐVT nhỏ nhất, 25 tình huống — cấu trúc đọc thẳng từ CSDL thật" />
      <Card style={{ padding: '6px 12px' }}>
                  <Tabs style={{ margin: 0, flexWrap: 'wrap' }}>{TABS.map(([k, l]) => <button key={k} className={`tab ${tab === k ? 'active' : ''}`} onClick={() => setTab(k)}>{l}</button>)}</Tabs>
                </Card>
      <ErrorBox error={q.error ? errorText(q.error) : null} />
      {tab === 'tom-tat' && <TomTat schema={q.data} onOpen={open} go={setTab} />}
      {tab === 'tong-quan' && <TongQuan schema={q.data} onOpen={open} />}
      {tab === 'vi-du' && <ViDu onOpen={open} />}
      {tab === 'quy-trinh' && <QuyTrinh onOpen={open} />}
      {tab === 'dvt' && <Dvt onOpen={open} />}
      {tab === 'bang' && (q.isLoading ? <Loading /> : q.data ? <Bang schema={q.data} table={table} setTable={setTable} /> : null)}
      {tab === 'json' && <JsonMau />}
      {tab === 'tinh-huong' && <TinhHuong onOpen={open} />}
      {tab === 'mo-rong' && <MoRong schema={q.data} />}
    </>
  );
}
