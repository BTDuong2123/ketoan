/**
 * Câu báo lỗi kiểm tra dữ liệu và các cách hiểu khuôn dễ đổi khi nâng zod.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { patchOf } from '../src/core/http.js';
import { issueTexts } from '../src/core/zod-messages.js';
import { call, setupTenant, type TestCtx } from './helpers.js';

const texts = (schema: z.ZodType, value: unknown) => {
  const r = schema.safeParse(value);
  return r.success ? [] : issueTexts(r.error.issues);
};

describe('câu tiếng Việt cho lỗi của zod', () => {
  it.each<[string, z.ZodType, unknown, string[]]>([
    ['thiếu trường', z.object({ name: z.string() }), {}, ['Tên: thiếu']],
    ['sai kiểu', z.object({ amount: z.number() }), { amount: 'a' }, ['Số tiền: sai kiểu (cần number)']],
    ['số lẻ ở ô số nguyên', z.object({ n: z.number().int() }), { n: 1.5 }, ['n: sai kiểu (cần integer)']],
    ['ô chữ trống', z.object({ code: z.string().min(1) }), { code: '' }, ['Mã: không được để trống']],
    ['chữ quá ngắn, quá dài', z.object({ a: z.string().min(3), b: z.string().max(2) }), { a: 'x', b: 'xxx' }, ['a: ít nhất 3 ký tự', 'b: tối đa 2 ký tự']],
    ['ngoài khoảng số', z.object({ a: z.number().min(1), b: z.number().max(5) }), { a: 0, b: 6 }, ['a: không được nhỏ hơn 1', 'b: không được lớn hơn 5']],
    ['thiếu dòng', z.object({ lines: z.array(z.string()).min(1) }), { lines: [] }, ['Dòng phiếu: phải có ít nhất 1 dòng']],
    ['ngoài danh sách chọn', z.object({ kind: z.enum(['a', 'b']) }), { kind: 'c' }, ['kind: phải là một trong: a, b']],
    ['danh sách chọn: thiếu', z.object({ kind: z.enum(['a', 'b']) }), {}, ['kind: thiếu']],
    ['đường dẫn tới dòng', z.object({ lines: z.array(z.object({ sku: z.string() })) }), { lines: [{ sku: 'x' }, {}] }, ['Dòng phiếu › dòng 2 › Mã hàng: thiếu']],
    ['sai định dạng', z.object({ d: z.string().regex(/^\d+$/) }), { d: 'x' }, ['d: không hợp lệ']],
    ['câu viết riêng trong khuôn', z.object({ d: z.string().regex(/^\d+$/, 'Chỉ nhập số') }), { d: 'x' }, ['d: Chỉ nhập số']],
    ['sai kiểu thì không báo thêm độ dài', z.object({ code: z.string().min(1) }), { code: [] }, ['Mã: sai kiểu (cần string)']],
  ])('%s', (_name, schema, value, expected) => {
    expect(texts(schema, value)).toEqual(expected);
  });
});

it('patchOf: trường không gửi thì không bị điền giá trị mặc định', () => {
  const schema = patchOf(z.object({ name: z.string().min(1), isActive: z.boolean().default(true) }));
  expect(schema.parse({})).toEqual({});
  expect(schema.parse({ isActive: false })).toEqual({ isActive: false });
  expect(schema.safeParse({ name: '' }).success).toBe(false);
});

describe('qua API', () => {
  let t: TestCtx;
  beforeAll(async () => { t = await setupTenant(); });
  afterAll(async () => { await t.app.close(); });

  it('dữ liệu sai: 400 kèm câu tiếng Việt từng trường', async () => {
    const r = await call(t, 'POST', '/api/v1/warehouses', { code: 'K1', name: '' });
    expect(r.status).toBe(400);
    expect(r.body.error).toEqual({ code: 'VALIDATION_ERROR', message: 'Dữ liệu gửi lên không hợp lệ', details: ['Chi nhánh: thiếu', 'Tên: không được để trống'] });
  });

  it('khoá lạ ở tài khoản ngầm định: báo tên khoá', async () => {
    const r = await call(t, 'PUT', '/api/v1/posting/defaults', { unknownKey: '111' });
    expect(r.status).toBe(400);
    expect(r.body.error.details[0]).toMatch(/^unknownKey: phải là một trong: cash, /);
  });

  it('sửa tên tài khoản không làm mất các dấu theo dõi', async () => {
    const find = async () => (await call(t, 'GET', '/api/v1/accounts?search=131')).body.data.find((a: { code: string }) => a.code === '131');
    const before = await find();
    expect(before.trackPartner).toBe(true);
    expect((await call(t, 'PATCH', '/api/v1/accounts/131', { name: 'Phải thu (đổi tên)' })).status).toBe(200);
    expect(await find()).toEqual({ ...before, name: 'Phải thu (đổi tên)' });
  });
});
