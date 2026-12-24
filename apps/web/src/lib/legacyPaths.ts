/**
 * Địa chỉ trang và mã menu trước 24/12/2026 viết bằng tiếng Việt không dấu (/danh-muc/tai-khoan…); nay là tiếng Anh
 * (/catalogs/accounts…). Dấu trang, link đã gửi, thẻ đang mở và mục đã ghim theo tên cũ vẫn dùng được nhờ bảng ở đây.
 */
import legacy from './legacyPaths.json';

const paths = legacy.paths as Record<string, string>;
const params = legacy.params as Record<string, string>;
const values = legacy.values as Record<string, string>;
const menuKeys = legacy.menuKeys as Record<string, string>;
const own = (o: Record<string, string>, k: string) => (Object.hasOwn(o, k) ? o[k] : undefined);

/** Đổi địa chỉ cũ sang mới; trả null khi địa chỉ không phải loại cũ. Phần đuôi (mã NCC, mã hàng…) giữ nguyên. */
export function fromLegacyPath(pathname: string, search = ''): { pathname: string; search: string } | null {
  const parts = pathname.replace(/\/+$/, '').split('/');
  for (let n = parts.length; n > 1; n--) {
    const next = own(paths, parts.slice(0, n).join('/'));
    if (next === undefined) continue;
    const q = new URLSearchParams();
    new URLSearchParams(search).forEach((v, k) => q.append(own(params, k) ?? k, own(values, v) ?? v));
    const s = q.toString();
    return { pathname: [next, ...parts.slice(n)].join('/'), search: s ? `?${s}` : '' };
  }
  return null;
}

/** Mã mục menu cũ → mới (danh sách đã ghim). */
export const fromLegacyMenuKey = (key: string): string => own(menuKeys, key) ?? key;

/** Gọi một lần lúc mở phần mềm, trước khi định tuyến: địa chỉ cũ trên thanh địa chỉ được thay bằng địa chỉ mới. */
export function redirectLegacyLocation(): void {
  const to = fromLegacyPath(window.location.pathname, window.location.search);
  if (to) window.history.replaceState(null, '', to.pathname + to.search + window.location.hash);
}
