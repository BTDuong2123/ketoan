/**
 * GỌI RA NGOÀI tới địa chỉ do người dùng khai (kết nối hệ thống khác). Dùng safeFetch thay cho fetch:
 *  - chỉ http / https;
 *  - chặn dải liên kết cục bộ (169.254.0.0/16, fe80::/10, 0.0.0.0/8) — nơi máy chủ đám mây để khoá truy cập nội bộ;
 *  - tự theo chuyển hướng (tối đa 3 lần), kiểm lại từng địa chỉ và KHÔNG gửi khoá bí mật sang máy chủ khác.
 * Mạng nội bộ (10.x, 192.168.x, 127.x) vẫn cho: hệ thống bán hàng có thể đặt cùng máy / cùng mạng.
 */
import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';

const blocked = new BlockList();
blocked.addSubnet('169.254.0.0', 16, 'ipv4');
blocked.addSubnet('0.0.0.0', 8, 'ipv4');
blocked.addSubnet('fe80::', 10, 'ipv6');
blocked.addAddress('::', 'ipv6');
blocked.addAddress('fd00:ec2::254', 'ipv6');

export const isBlockedAddress = (ip: string): boolean => blocked.check(ip, isIP(ip) === 6 ? 'ipv6' : 'ipv4');

async function assertAllowed(u: URL): Promise<void> {
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('chỉ nhận địa chỉ http hoặc https');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  const ips = isIP(host) ? [host] : (await lookup(host, { all: true })).map((a) => a.address);
  if (ips.some(isBlockedAddress)) throw new Error('địa chỉ này không được phép gọi tới');
}

const REDIRECTS = [301, 302, 303, 307, 308];

export async function safeFetch(input: string | URL, init: RequestInit = {}): Promise<Response> {
  let url = new URL(input);
  const headers = new Headers(init.headers);
  for (let hop = 0; ; hop += 1) {
    await assertAllowed(url);
    const res = await fetch(url, { ...init, headers, redirect: 'manual' });
    const to = REDIRECTS.includes(res.status) ? res.headers.get('location') : null;
    if (!to) return res;
    await res.body?.cancel();
    if (init.method && init.method !== 'GET') throw new Error('hệ thống nguồn chuyển hướng yêu cầu gửi — khai đúng địa chỉ cuối cùng');
    if (hop >= 3) throw new Error('chuyển hướng quá nhiều lần');
    const next = new URL(to, url);
    if (next.origin !== url.origin) headers.delete('authorization');
    url = next;
  }
}
