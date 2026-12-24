/** Bản thử (ENV_LABEL) và sổ thuế (BOOK_MODE): nhãn nhắc trên khung trang để không nhập nhầm số thật. */
import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

export function useEnvLabel() {
  const info = useQuery({ queryKey: ['book-mode'], queryFn: () => api.get<{ bookMode?: string; envLabel?: string }>('/api/v1/system/health'), staleTime: Infinity }).data;
  const envLabel = (info?.envLabel ?? '').trim();
  useEffect(() => {
    if (envLabel && !document.title.startsWith(`[${envLabel}]`)) document.title = `[${envLabel}] ${document.title}`;
  });
  // Dải nhắc cao cố định (--env-h) để khung trang trừ đúng phần này, cả trang không dài hơn màn hình.
  useEffect(() => {
    if (!envLabel) return;
    document.documentElement.style.setProperty('--env-h', '18px');
    return () => { document.documentElement.style.removeProperty('--env-h'); };
  }, [envLabel]);
  return { envLabel, taxBook: info?.bookMode === 'tax' };
}
