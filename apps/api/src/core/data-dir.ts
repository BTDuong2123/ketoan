/**
 * Thư mục dữ liệu trên ổ đĩa của máy chủ (DATA_DIR, trong Docker là ổ riêng nên dựng lại không mất).
 * Bản trước 24/12/2026 đặt tên thư mục tiếng Việt: lần đầu dùng thì đổi tên thư mục cũ, tệp bên trong giữ nguyên.
 */
import { existsSync, renameSync } from 'node:fs';
import path from 'node:path';

const OLD_NAMES = { assistant: 'tro-ly', attachments: 'dinh-kem', purchasing: 'mua-hang' } as const;

export function dataDir(name: keyof typeof OLD_NAMES, ...parts: string[]): string {
  const root = path.resolve(process.env.DATA_DIR ?? './data');
  const dir = path.join(root, name), old = path.join(root, OLD_NAMES[name]);
  if (!existsSync(dir) && existsSync(old)) renameSync(old, dir);
  return path.join(dir, ...parts);
}
