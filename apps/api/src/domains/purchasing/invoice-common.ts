/** Hàm nhỏ dùng chung khi xử lý hoá đơn. */
import { z } from 'zod';

export const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const money = z.number().finite();
export const iso = (v: unknown) => (v ? String(v instanceof Date ? v.toISOString() : v).slice(0, 10) : '');
export const ts = (v: unknown) => (v ? new Date(v as string).toISOString() : undefined);
export const json = (v: unknown) => (typeof v === 'string' ? JSON.parse(v) : v) as Record<string, unknown>;
export const r2 = (x: number) => Math.round(x * 100) / 100;
