/** Đọc / ghi JSON trong localStorage; trình duyệt chặn (chế độ riêng tư) hoặc dữ liệu hỏng thì dùng giá trị mặc định. */
export function readLocal<T>(key: string, fallback: T): T {
  try { return (JSON.parse(localStorage.getItem(key) ?? 'null') as T | null) ?? fallback; } catch { return fallback; }
}
export function writeLocal(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* chế độ riêng tư */ }
}
