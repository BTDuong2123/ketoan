/** Dùng chung của màn Kỳ kế toán. */
import { DOC_TYPE_GROUPS, DOC_TYPE_LABELS, type DocType } from '@ketoan/contracts';

export interface LockRow { id: string; branch: string | null; docType: string; lockedBy: string; lockedAt: string }
export interface Period { id: string; year: number; month: number; startDate: string; endDate: string; locks: LockRow[] }
export interface Grid { branches: { code: string; name: string; isActive: boolean }[]; locks: LockRow[] }
export interface CheckItem { key: string; label: string; count: number; amount?: number; detail?: string; link: string }
export interface LockEvent { id: string; period: string; branch: string | null; docType: string; action: 'lock' | 'unlock'; reason: string | null; actorName: string; createdAt: string }
export const typeLabel = (t: string) => (t === '*' ? 'mọi loại chứng từ' : DOC_TYPE_LABELS[t as DocType] ?? t);
export const ALL_TYPES = DOC_TYPE_GROUPS.flatMap((g) => g.types);

/** Danh sách mã dài: hiện 12 mã đầu, còn lại ghi "và N chi nhánh khác" (di chuột để xem đủ). */
export const shortList = (s: string, max = 12) => { const a = s.split(', '); return a.length <= max ? s : `${a.slice(0, max).join(', ')} và ${a.length - max} chi nhánh khác`; };
