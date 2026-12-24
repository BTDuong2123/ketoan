/** Cảnh báo kế hoạch, định mức. */
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { date, money } from '@/lib/format';
import { Card } from '@/components/ui';

/* ================================================================== Cảnh báo ở Tổng quan */

interface Alerts {
  today: string;
  receivable: { overdue: { count: number; amount: number }; dueSoon: { count: number; amount: number } };
  payable: { overdue: { count: number; amount: number }; dueSoon: { count: number; amount: number } };
  contractPayments: { contractCode: string; contractName: string; seq: number; dueDate: string; amount: number; overdue: boolean }[];
  contractsExpiring: { code: string; name: string; endDate: string }[];
}

export function AlertsPanel() {
  const q = useQuery({ queryKey: ['alerts'], queryFn: () => api.get<Alerts>('/api/v1/alerts'), staleTime: 60_000 });
  const a = q.data;
  if (!a) return null;
  const items: { text: string; link: string; bad?: boolean }[] = [];
  if (a.receivable.overdue.count) items.push({ text: `${a.receivable.overdue.count} khoản phải thu quá hạn: ${money(a.receivable.overdue.amount)}`, link: '/cong-no/khoan-cong-no', bad: true });
  if (a.payable.overdue.count) items.push({ text: `${a.payable.overdue.count} khoản phải trả quá hạn: ${money(a.payable.overdue.amount)}`, link: '/cong-no/khoan-cong-no', bad: true });
  if (a.receivable.dueSoon.count) items.push({ text: `${a.receivable.dueSoon.count} khoản phải thu đến hạn trong 7 ngày: ${money(a.receivable.dueSoon.amount)}`, link: '/cong-no/khoan-cong-no' });
  if (a.payable.dueSoon.count) items.push({ text: `${a.payable.dueSoon.count} khoản phải trả đến hạn trong 7 ngày: ${money(a.payable.dueSoon.amount)}`, link: '/cong-no/khoan-cong-no' });
  for (const c of a.contractPayments) items.push({ text: `Hợp đồng ${c.contractCode}${c.contractName ? ` (${c.contractName})` : ''} kỳ ${c.seq} ${c.overdue ? 'đã quá hạn' : 'đến hạn'} ngày ${date(c.dueDate)}: ${money(c.amount)}`, link: '/bao-cao/lich-thanh-toan-hop-dong', bad: c.overdue });
  for (const c of a.contractsExpiring) items.push({ text: `Hợp đồng ${c.code} (${c.name}) hết hạn ngày ${date(c.endDate)}`, link: '/bao-cao/lich-thanh-toan-hop-dong' });
  if (!items.length) return null;
  return (
    <Card style={{ marginBottom: 14, padding: '10px 16px' }}>
            <b>Cần chú ý</b>
            <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
              {items.map((x) => <li key={x.text}><Link to={x.link} className={x.bad ? 'text-bad' : ''}>{x.text}</Link></li>)}
            </ul>
          </Card>
  );
}
