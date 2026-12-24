/**
 * BẢO MẬT — mỗi phép thử là một cách tấn công: vào không cần đăng nhập, dò mật khẩu, đọc dữ liệu đơn vị khác, tệp / đường dẫn /
 * ô CSV mang mã độc, lấy khoá bí mật của kết nối, gọi vào địa chỉ nội bộ.
 */
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SECRET_MASK, csvCell, isHttpUrl } from '@ketoan/contracts';
import { closeDb, db } from '../src/db/client.js';
import { LOGIN_LIMITS } from '../src/core/security/login-guard.js';
import { isBlockedAddress, safeFetch } from '../src/core/security/outbound.js';
import { call, saleDoc, setupTenant, type TestCtx } from './helpers.js';

const MARK = 'BIMAT_DON_VI_A';
let a: TestCtx;
let b: TestCtx;
let tenantA = '';
type Op = { method: string; path: string };
let ops: Op[] = [];

beforeAll(async () => {
  a = await setupTenant();
  b = await setupTenant();
  tenantA = String((await db.selectFrom('tenants').select('id').where('code', '=', a.tenantCode).executeTakeFirstOrThrow()).id);
  const spec = (a.app as unknown as { swagger(): { paths: Record<string, Record<string, unknown>> } }).swagger();
  ops = Object.entries(spec.paths).flatMap(([path, ms]) => Object.keys(ms).map((method) => ({ method: method.toUpperCase(), path }))).filter((o) => o.path.startsWith('/api/v1/'));
});
afterAll(async () => { await a.app.close(); await b.app.close(); await closeDb(); });

const send = (t: TestCtx, method: string, url: string, headers: Record<string, string> = {}, payload?: unknown) =>
  t.app.inject({ method: method as 'GET', url, headers, payload: payload as never });
const bearer = (t: TestCtx) => ({ authorization: `Bearer ${t.token}` });
const fill = (path: string, id = '1') => path.replace(/\{id\}/g, id).replace(/\{[^}]+\}/g, '1');

describe('Không đăng nhập', () => {
  /** Đường dẫn cố ý công khai. Thêm mục mới ở đây = quyết định cho người lạ gọi được. */
  const PUBLIC = ['POST /api/v1/auth/login', 'GET /api/v1/auth/wp-sso', 'POST /api/v1/auth/wp-sso', 'GET /api/v1/system/health', 'GET /api/v1/addins/assistant/images/{name}'];

  it('mọi đường dẫn khác đều đòi đăng nhập, kể cả khi mã hoá ký tự trên đường dẫn để né', async () => {
    expect(ops.length).toBeGreaterThan(300);
    const open: string[] = [];
    for (const o of ops) {
      const name = `${o.method} ${o.path}`;
      if (PUBLIC.includes(name)) continue;
      for (const url of [fill(o.path), fill(o.path).replace('/api/', '/%61pi/'), fill(o.path).replace('/v1/', '/v%31/')]) {
        const r = await send(a, o.method, url, {}, o.method === 'GET' ? undefined : {});
        if (r.statusCode !== 401) open.push(`${name} qua ${url} → ${r.statusCode}`);
      }
    }
    expect(open).toEqual([]);
  });
});

describe('Dò mật khẩu', () => {
  const login = (email: string, password: string) => send(a, 'POST', '/api/v1/auth/login', {}, { tenantCode: a.tenantCode, email, password });

  it('sai quá số lần thì chặn, kể cả khi sau đó nhập đúng; tài khoản khác không bị ảnh hưởng', async () => {
    for (const email of ['do1@ketoan.local', 'do2@ketoan.local']) {
      expect((await call(a, 'POST', '/api/v1/users', { email, fullName: email, role: 'viewer', password: 'Dung@12345' })).status).toBe(201);
    }
    for (let i = 0; i < LOGIN_LIMITS.accountFromIp; i++) expect((await login('do1@ketoan.local', `sai${i}`)).statusCode).toBe(401);
    expect((await login('do1@ketoan.local', 'sai')).statusCode).toBe(429);
    expect((await login('do1@ketoan.local', 'Dung@12345')).statusCode).toBe(429);
    expect((await login('do2@ketoan.local', 'Dung@12345')).statusCode).toBe(200);
  });
});

describe('Cách ly giữa các đơn vị', () => {
  it('đơn vị B dùng mã của A: không đọc được, không sửa / xoá được gì', async () => {
    expect((await call(a, 'POST', '/api/v1/documents', saleDoc({ docKey: `pos:${MARK}`, partner: { code: 'KHA', name: MARK } }))).status).toBe(200);
    expect((await call(a, 'POST', '/api/v1/partners', { code: 'NCCA', name: MARK, kind: 'supplier' })).status).toBe(201);
    expect((await call(a, 'POST', '/api/v1/purchase/attachments', { ownerType: 'partner', ownerId: 'NCCA', kind: 'other', fileName: 'a.txt', mime: 'text/plain', dataBase64: Buffer.from(MARK).toString('base64') })).status).toBe(201);

    // Tên bảng lấy từ cấu trúc database nên phép thử tự phủ cả bảng thêm sau này.
    const tables = (await db.introspection.getTables()).filter((t) => !t.isView && ['id', 'tenant_id'].every((c) => t.columns.some((x) => x.name === c))).map((t) => t.name);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const anyDb = db as any;
    const snapshot = async () => Object.fromEntries(await Promise.all(tables.map(async (t) => [t, JSON.stringify(await anyDb.selectFrom(t).select((e: { fn: { countAll(): { as(n: string): unknown } } }) => e.fn.countAll().as('n')).where('tenant_id', '=', tenantA).execute())])));
    const ids = new Set<string>();
    for (const t of tables) for (const r of await anyDb.selectFrom(t).select('id').where('tenant_id', '=', tenantA).orderBy('id', 'desc').limit(2).execute()) ids.add(String(r.id));

    const before = await snapshot();
    const leaks: string[] = [];
    for (const o of ops.filter((x) => x.path.includes('{id}'))) {
      for (const id of ids) {
        const r = await send(b, o.method, fill(o.path, id), bearer(b), o.method === 'GET' ? undefined : { reason: 'x' });
        if (r.body.includes(MARK)) leaks.push(`${o.method} ${o.path} (${id})`);
      }
    }
    expect(leaks).toEqual([]);
    expect(await snapshot()).toEqual(before);
  });
});

describe('Dữ liệu mang mã độc', () => {
  it('ký tự lạ trong tham số không làm lỗi hệ thống (không lọt vào câu SQL)', async () => {
    for (const evil of [`' OR '1'='1`, '\u0000', '1;DROP TABLE users']) {
      const r = await send(a, 'GET', `/api/v1/purchase/suppliers/${encodeURIComponent(evil)}`, bearer(a));
      expect([400, 404]).toContain(r.statusCode);
    }
  });

  it('tệp HTML tải lên chỉ tải về được, không mở thành trang web', async () => {
    const up = await call(a, 'POST', '/api/v1/purchase/attachments', { ownerType: 'partner', ownerId: 'NCCA', kind: 'other', fileName: 'a.html', mime: 'text/html', dataBase64: Buffer.from('<script>1</script>').toString('base64') });
    const f = await send(a, 'GET', `/api/v1/purchase/attachments/${up.body.data.id}/file`, bearer(a));
    expect(f.headers['content-type']).toBe('application/octet-stream');
    expect(f.headers['content-disposition']).toMatch(/^attachment/);
    expect(f.headers['x-content-type-options']).toBe('nosniff');
  });

  it('đường dẫn phiếu gốc dạng javascript: bị bỏ, http(s) được giữ', async () => {
    const urlOf = async (docKey: string, url: string) => {
      expect((await call(a, 'POST', '/api/v1/documents', saleDoc({ docKey, docNo: docKey, sourceRef: { type: 't', id: '1', url } }))).status).toBe(200);
      const row = await db.selectFrom('accounting_events').select('payload').where('tenant_id', '=', tenantA).where('doc_key', '=', docKey).executeTakeFirstOrThrow();
      return (row.payload as { sourceRef: { url?: string } }).sourceRef.url;
    };
    expect(await urlOf('pos:js', 'javascript:alert(1)')).toBeUndefined();
    expect(await urlOf('pos:http', 'https://shop.vn/1')).toBe('https://shop.vn/1');
    expect(['javascript:alert(1)', 'data:text/html,x', ' JavaScript:alert(1)'].some(isHttpUrl)).toBe(false);
  });

  it('ô CSV bắt đầu bằng = + - @ không thành công thức Excel; số âm giữ nguyên', () => {
    expect(csvCell('=HYPERLINK("http://x")')).toBe(`"'=HYPERLINK(""http://x"")"`);
    expect(csvCell('@SUM(1)')).toBe("'@SUM(1)");
    expect([csvCell(-5000), csvCell('-5000'), csvCell('Công ty A')]).toEqual(['-5000', '-5000', 'Công ty A']);
  });
});

describe('Kết nối hệ thống khác', () => {
  const conn = (url: string, apiKey: string) => ({ connections: [{ code: 'banhang', name: 'Bán hàng', kind: 'standard', url, apiKey }] });

  it('đổi sang máy chủ khác thì phải nhập lại khoá (không gửi khoá đang lưu cho máy lạ)', async () => {
    expect((await call(a, 'PUT', '/api/v1/connections', conn('https://shop.vn/pending', 'KHOA'))).status).toBe(200);
    expect((await call(a, 'PUT', '/api/v1/connections', conn('https://ke-xau.vn/pending', SECRET_MASK))).status).toBe(400);
    expect((await call(a, 'PUT', '/api/v1/connections', conn('https://shop.vn/pending2', SECRET_MASK))).status).toBe(200);
    expect((await call(a, 'PUT', '/api/v1/connections', conn('file:///etc/passwd', 'x'))).status).toBe(400);
  });

  it('không gọi tới địa chỉ khoá nội bộ của máy chủ đám mây, kể cả qua chuyển hướng; không mang khoá sang máy khác', async () => {
    expect(['169.254.169.254', '0.0.0.0', 'fe80::1', '::ffff:169.254.169.254'].every(isBlockedAddress)).toBe(true);
    expect(['127.0.0.1', '192.168.1.5', '8.8.8.8'].some(isBlockedAddress)).toBe(false);
    await expect(safeFetch('http://169.254.169.254/latest')).rejects.toThrow('không được phép');

    const seen: (string | undefined)[] = [];
    const other = createServer((req, res) => { seen.push(req.headers.authorization); res.end('ok'); });
    await new Promise<void>((r) => other.listen(0, '127.0.0.1', r));
    const portB = (other.address() as AddressInfo).port;
    const src = createServer((req, res) => { res.writeHead(302, { location: req.url === '/meta' ? 'http://169.254.169.254/' : `http://127.0.0.1:${portB}/` }); res.end(); });
    await new Promise<void>((r) => src.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${(src.address() as AddressInfo).port}`;
    try {
      await expect(safeFetch(`${base}/meta`)).rejects.toThrow('không được phép');
      expect((await safeFetch(`${base}/x`, { headers: { authorization: 'Bearer KHOA' } })).status).toBe(200);
      expect(seen).toEqual([undefined]);
    } finally { src.close(); other.close(); }
  });
});
