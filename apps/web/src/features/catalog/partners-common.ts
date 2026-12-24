/** Kiểu dữ liệu, truy vấn dùng chung của danh mục đối tượng. */
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

export interface Partner {
  code: string; name: string; kind: string; taxCode: string | null; address: string | null; email: string | null; phone: string | null;
  groupCode: string | null; isActive: boolean; paymentTermDays: number | null; creditLimit: number | null; note: string;
  contactName: string; bankAccountNo: string; bankAccountHolder: string; bankName: string; maxOpenDocs: number | null;
  mobile: string; fax: string; website: string; position: string; companyName: string; companyAddress: string; shortName: string;
  managerCode: string | null; branchCode: string | null; createdAt: string | null; createdBy: string; createdTime?: string | null; alsoKinds?: string[];
  birthDate: string | null; gender: string; alias: string; isProspect: boolean; customerType: string;
}

export interface Group { code: string; name: string; parentCode: string | null; kind: string; note: string; isActive: boolean; partners: number }
export interface Dim { code: string; name: string; isActive: boolean }
export const KIND: Record<string, string> = { customer: 'Khách hàng', supplier: 'Nhà cung cấp', employee: 'Nhân viên', internal: 'Nội bộ', other: 'Khác' };
export const useGroups = () => useQuery({ queryKey: ['partner-groups'], queryFn: () => api.get<Group[]>('/api/v1/partner-groups'), staleTime: 60_000 });
export const useEmployees = () => useQuery({ queryKey: ['dimensions', 'employee'], queryFn: () => api.get<Dim[]>('/api/v1/dimensions/employee'), staleTime: 60_000 });
export const num = (s: string) => { const v = s.replace(/[^\d]/g, ''); return v === '' ? null : Number(v); };
