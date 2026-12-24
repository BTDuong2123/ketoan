/**
 * NHẬP DỮ LIỆU KHỞI ĐẦU (MH20) — đưa số liệu từ tệp Excel xuất ở phần mềm cũ vào ERP để chạy thử / bắt đầu dùng.
 * Một màn, 3 thẻ; thẻ nào cũng: chọn tệp → chọn sheet → Phân tích (xem trước, không ghi) → Ghi. Chạy lại được (có rồi thì đè).
 *   ① Giá mua theo NCC — tệp dòng phiếu nhập: giá = TT trước VAT ÷ SL của dòng mới nhất, theo ĐVT của dòng (trống = ĐVT nhỏ nhất).
 *   ② Cân tồn kho — tệp tồn theo kho: so với tồn trên sổ ERP từng kho → mỗi kho một phiếu điều chỉnh (+/−) ghi sổ ngay.
 *   ③ Tồn max — tệp (Kho, Mã hàng, Tồn max) → bảng tồn max (min = 0).
 * Cột "Kho" là mã kho ở Danh mục kho (DM12); không có thì thử mã chi nhánh (dùng kho mặc định).
 */
import { useState } from 'react';
import { PageHeader } from '@/components/PageHeader';
import '../ton-max/ton-max.css';
import { Card, Tabs } from '@/components/ui';
import { GiaMua } from './GiaMuaBanDau';
import { CanTon } from './CanTonBanDau';
import { TonMax } from './TonMaxBanDau';

type Tab = 'gia' | 'ton' | 'max';

export function KhoiDauPage() {
  const [tab, setTab] = useState<Tab>('gia');
  return (
    <>
      <PageHeader title="Nhập dữ liệu khởi đầu" code="MH20" helpKey="mua-hang-khoi-dau" subtitle="Đưa số liệu từ tệp Excel của phần mềm cũ vào ERP: giá mua theo NCC, cân tồn kho các shop (phiếu điều chỉnh tự động), tồn max. Chạy lại được — có rồi thì đè" />
      <Card>
                  <Tabs style={{ padding: '8px 12px 0' }}>
                                  {([['gia', '① Giá mua theo NCC'], ['ton', '② Cân tồn kho (phiếu điều chỉnh)'], ['max', '③ Tồn max']] as [Tab, string][]).map(([k, l]) => <button key={k} className={`tab ${tab === k ? 'active' : ''}`} onClick={() => setTab(k)}>{l}</button>)}
                                </Tabs>
                  <div style={{ paddingTop: 8 }}>{tab === 'gia' ? <GiaMua /> : tab === 'ton' ? <CanTon /> : <TonMax />}</div>
                </Card>
    </>
  );
}
