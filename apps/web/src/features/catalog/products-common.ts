/** Kiểu dữ liệu, truy vấn dùng chung của danh mục mặt hàng. */
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

export type ClassKind = 'brand' | 'industry' | 'group' | 'type';
export const KINDS: [ClassKind, string][] = [['group', 'Nhóm hàng'], ['industry', 'Ngành hàng'], ['brand', 'Nhãn hàng'], ['type', 'Loại hàng']];
export interface ItemClass { code: string; name: string; parentCode: string | null; isActive: boolean; products: number; skuCode?: string }
export const useClasses = (kind: ClassKind) => useQuery({ queryKey: ['item-classes', kind], queryFn: () => api.get<ItemClass[]>(`/api/v1/item-classes/${kind}`), staleTime: 60_000 });

/** Đường dẫn trong cây: cấp 1 / cấp 2 / … — ghép theo tên (mặc định) hoặc theo mã. */
export function pathOf(list: { code: string; name: string; parentCode: string | null }[], by: 'name' | 'code' = 'name') {
  const byCode = new Map(list.map((c) => [c.code, c]));
  const memo = new Map<string, string>();
  const path = (code: string | null, depth = 0): string => {
    if (!code) return '';
    if (memo.has(code)) return memo.get(code)!;
    const c = byCode.get(code);
    if (!c) return code;
    const p = c.parentCode && c.parentCode !== code && depth < 20 ? path(c.parentCode, depth + 1) : '';
    const own = by === 'code' ? c.code : c.name;
    const out = p ? `${p} / ${own}` : own;
    memo.set(code, out);
    return out;
  };
  return path;
}
