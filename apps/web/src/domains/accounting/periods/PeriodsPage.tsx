/**
 * Kỳ kế toán và khoá sổ (ACC2).
 *  - Tab "Đóng / mở kỳ": lưới chi nhánh × loại chứng từ của một kỳ; tick ô để khoá, bỏ tick để mở.
 *    Bấm tên chi nhánh để đảo cả hàng, bấm tên loại chứng từ để đảo cả cột (trên các chi nhánh đang hiện).
 *    "Đóng kỳ" khoá mọi ô của các chi nhánh đang hiện. Mở khoá bắt buộc ghi lý do.
 *    Có bảng kiểm trước khi khoá: chứng từ lỗi, lệch, chưa tính giá vốn, chưa kết chuyển…
 *  - Tab "Danh sách kỳ": khai kỳ cả năm; xem và mở các dòng khoá (kể cả khoá chung mọi chi nhánh / mọi loại).
 *  - Tab "Nhật ký": ai khoá, ai mở, lúc nào, lý do.
 *  - Tab "Khoá theo ngày": khoá dữ liệu đến ngày, chỉ sửa trong N ngày, chỉ lập phiếu hôm nay, cấm kế toán viên huỷ.
 *    Chủ đơn vị, kế toán trưởng không bị các luật này chặn (khoá kỳ vẫn áp cho mọi người).
 * Kỳ là tháng dương lịch; tự tạo khi có chứng từ, hoặc khai trước cả năm.
 */
import { useState } from 'react';
import { PageHeader } from '@/components/PageHeader';
import { Field, Tab, Tabs, Card } from '@/components/ui';
import { DateLockTab, ListTab, LogTab } from './PeriodLockTabs';
import { GridTab } from './PeriodGridTab';

export function PeriodsPage() {
  const now = new Date();
  const [tab, setTab] = useState<'grid' | 'list' | 'log' | 'date'>('grid');
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  return (
    <>
      <PageHeader title="Đóng / mở kỳ kế toán" code="ACC2" subtitle="Khoá kỳ theo chi nhánh và loại chứng từ để chặn thêm, sửa, huỷ chứng từ" helpKey="accounting-periods" />
      <Card>
                  <Tabs>
                                  <Tab active={tab === 'grid'} onClick={() => setTab('grid')}>Đóng / mở kỳ</Tab>
                                  <Tab active={tab === 'list'} onClick={() => setTab('list')}>Danh sách kỳ</Tab>
                                  <Tab active={tab === 'log'} onClick={() => setTab('log')}>Nhật ký khoá / mở</Tab>
                                  <Tab active={tab === 'date'} onClick={() => setTab('date')}>Khoá theo ngày</Tab>
                                </Tabs>
                  {tab === 'date' ? <DateLockTab /> : <div className="filters">
                    <Field label="Năm"><input className="input w-sm" type="number" value={year} onChange={(e) => setYear(Number(e.target.value))} /></Field>
                    {tab !== 'list' && (
                      <Field label="Tháng">
                                              <select className="select input w-sm" value={month} onChange={(e) => setMonth(Number(e.target.value))}>
                                                {Array.from({ length: 12 }, (_, i) => <option key={i + 1} value={i + 1}>Tháng {i + 1}</option>)}
                                              </select>
                                            </Field>
                    )}
                  </div>}
                  {tab === 'grid' ? <GridTab year={year} month={month} /> : tab === 'list' ? <ListTab year={year} /> : tab === 'log' ? <LogTab year={year} month={month} /> : null}
                </Card>
    </>
  );
}
