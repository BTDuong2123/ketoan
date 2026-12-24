/** Dùng chung của Kế hoạch tài chính. */
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { today } from '@/lib/format';

export const thisMonth = () => today().slice(0, 7);
export const mm = (p: string) => `${p.slice(5)}/${p.slice(0, 4)}`;
export const parseMoney = (s: string) => Number(s.replace(/[^\d]/g, '')) || 0;
interface Dim { code: string; name: string; isActive: boolean }
export const useDepartments = () => useQuery({ queryKey: ['dimensions', 'department'], queryFn: () => api.get<Dim[]>('/api/v1/dimensions/department'), staleTime: 60_000 });
export const useCostItems = () => useQuery({ queryKey: ['dimensions', 'cost_item'], queryFn: () => api.get<Dim[]>('/api/v1/dimensions/cost_item'), staleTime: 60_000 });
