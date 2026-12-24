/**
 * CHỐNG DÒ MẬT KHẨU: đếm số lần SAI trong một khoảng thời gian, quá ngưỡng thì từ chối (429) tới khi hết khoảng đó.
 * Ba mức cùng lúc: theo tài khoản + địa chỉ máy, theo tài khoản (nhiều máy cùng dò), theo địa chỉ máy (một máy dò nhiều tài khoản).
 * Đăng nhập đúng thì xoá bộ đếm của tài khoản ở máy đó. Lưu trong bộ nhớ tiến trình (docker-compose chạy một tiến trình api).
 */
import { Errors } from '../errors.js';

const WINDOW_MS = 15 * 60_000;
const MAX_KEYS = 20_000;
export const LOGIN_LIMITS = { accountFromIp: 8, account: 50, ip: 100 } as const;

const fails = new Map<string, { n: number; until: number }>();

const live = (key: string, now: number) => {
  const f = fails.get(key);
  if (f && f.until <= now) { fails.delete(key); return undefined; }
  return f;
};

function sweep(now: number): void {
  for (const [k, f] of fails) if (f.until <= now) fails.delete(k);
  // Vẫn quá nhiều (bị dội yêu cầu): bỏ các khoá cũ nhất để không phình bộ nhớ.
  for (const k of fails.keys()) { if (fails.size < MAX_KEYS) break; fails.delete(k); }
}

export interface LoginGuard { check(): void; fail(): void; success(): void }

/** Bộ chặn cho một lần thử: check() trước khi kiểm mật khẩu, rồi fail() hoặc success(). */
export function loginGuard(account: string, ip: string): LoginGuard {
  const keys: [string, number][] = [[`ai:${account}|${ip}`, LOGIN_LIMITS.accountFromIp], [`a:${account}`, LOGIN_LIMITS.account], [`i:${ip}`, LOGIN_LIMITS.ip]];
  return {
    check() {
      const now = Date.now();
      for (const [k, max] of keys) {
        const f = live(k, now);
        if (f && f.n >= max) throw Errors.tooManyRequests(`Sai quá nhiều lần. Thử lại sau ${Math.ceil((f.until - now) / 60_000)} phút.`);
      }
    },
    fail() {
      const now = Date.now();
      if (fails.size >= MAX_KEYS) sweep(now);
      for (const [k] of keys) {
        const f = live(k, now);
        if (f) f.n += 1; else fails.set(k, { n: 1, until: now + WINDOW_MS });
      }
    },
    success() { fails.delete(keys[0]![0]); },
  };
}
