/**
 * Tiện ích HTTP dùng chung: khuôn phản hồi, phân trang, bộ xử lý lỗi.
 */
import type { FastifyError, FastifyInstance, FastifySchemaCompiler } from 'fastify';
import { ZodError, z } from 'zod';
import { ERROR_CODES, type ApiSuccess, type PageMeta } from '@ketoan/contracts';
import { AppError } from './errors.js';
import { issueTexts } from './zod-messages.js';

/** Phản hồi thành công. */
export function ok<T>(data: T, meta?: ApiSuccess<T>['meta']): ApiSuccess<T> {
  return meta ? { ok: true, data, meta } : { ok: true, data };
}

/**
 * Tham số true/false trên URL. KHÔNG dùng z.coerce.boolean() vì nó biến chuỗi "false" thành true.
 * Nhận: true/false/1/0 (không phân biệt hoa thường); bỏ trống = undefined.
 */
export const queryBool = z
  .union([z.boolean(), z.string()])
  .optional()
  .transform((v) => (v === undefined || v === '' ? undefined : typeof v === 'boolean' ? v : ['true', '1', 'on', 'yes'].includes(v.toLowerCase())));

/** Tham số phân trang chuẩn cho mọi danh sách. */
/** Mã id trong đường dẫn (/…/:id): bigint tự tăng (1, 2, 3…), truyền dạng chuỗi số. */
export const idSchema = z.string().regex(/^[1-9][0-9]{0,18}$/, 'Mã không hợp lệ');
export const idParamSchema = z.object({ id: idSchema });

export const pageQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  /** Màn danh sách của phần mềm lấy toàn bộ (1.000.000); tích hợp ngoài có thể chia trang nhỏ. */
  pageSize: z.coerce.number().int().min(1).max(1_000_000).default(50),
});
export type PageQuery = z.infer<typeof pageQuerySchema>;

export function pageMeta(q: PageQuery, total: number): PageMeta {
  return { page: q.page, pageSize: q.pageSize, total };
}

/** Khuôn mô tả phản hồi cho tài liệu OpenAPI. */
export function okSchema<T extends z.ZodType>(data: T) {
  return z.object({ ok: z.literal(true), data, meta: z.record(z.string(), z.unknown()).optional() });
}

/**
 * Khuôn sửa một phần (PATCH) từ khuôn tạo mới: mọi trường không bắt buộc và bỏ giá trị mặc định. KHÔNG dùng .partial() trên
 * khuôn có .default(): zod 4 điền mặc định cả khi trường không được gửi, tức là sửa một trường sẽ ghi đè các trường khác.
 */
export function patchOf<S extends z.ZodRawShape>(schema: z.ZodObject<S>) {
  const shape = Object.fromEntries(Object.entries(schema.shape).map(([k, f]) => [k, z.optional(f instanceof z.ZodDefault ? f.unwrap() : f)]));
  return z.object(shape as { [K in keyof S]: z.ZodOptional<S[K] extends z.ZodDefault<infer I> ? I : S[K]> });
}

/** Kiểm dữ liệu vào của route bằng zod. Trả nguyên ZodError (bản của fastify-type-provider-zod chỉ giữ đường dẫn dạng chuỗi). */
export const zodValidator: FastifySchemaCompiler<z.ZodType> = ({ schema }) => (data) => {
  const r = schema.safeParse(data);
  return r.success ? { value: r.data } : { error: r.error };
};

/** Gắn bộ xử lý lỗi chung: mọi lỗi đều về khuôn { ok:false, error }. */
export function registerErrorHandler(app: FastifyInstance): void {
  app.setErrorHandler((err: FastifyError | AppError | ZodError, req, reply) => {
    if (err instanceof AppError) {
      return reply.status(err.httpStatus).send({ ok: false, error: { code: err.code, message: err.message, details: err.details } });
    }
    if (err instanceof ZodError) {
      return reply.status(400).send({
        ok: false,
        error: { code: ERROR_CODES.VALIDATION, message: 'Dữ liệu gửi lên không hợp lệ', details: issueTexts(err.issues) },
      });
    }
    // Lỗi ràng buộc ở database có thông điệp tiếng Việt (bút toán không cân, sổ cái chỉ thêm…)
    const pgCode = (err as { code?: string }).code;
    if (pgCode === '23514' || pgCode === '42501') {
      return reply.status(422).send({ ok: false, error: { code: ERROR_CODES.POSTING_FAILED, message: err.message } });
    }
    if (pgCode === '23505') {
      return reply.status(409).send({ ok: false, error: { code: ERROR_CODES.CONFLICT, message: 'Dữ liệu bị trùng (mã đã tồn tại)' } });
    }
    if (pgCode === '23503' && /update or delete/i.test(err.message)) {
      // Xoá một mã còn dữ liệu khác trỏ tới.
      return reply.status(409).send({ ok: false, error: { code: ERROR_CODES.CONFLICT, message: 'Mã đang được dùng ở dữ liệu khác nên không xoá được: bỏ tích theo dõi / đang dùng để ngừng' } });
    }
    if (pgCode === '23503') {
      return reply.status(422).send({ ok: false, error: { code: ERROR_CODES.VALIDATION, message: 'Tham chiếu tới mã chưa khai báo trong danh mục' } });
    }
    // Ký tự / giá trị database không nhận (ký tự NUL, số quá lớn, ngày sai…): lỗi của dữ liệu gửi lên, không phải của hệ thống.
    if (pgCode && ['22021', '22P05', '22P02', '22003', '22007', '22008'].includes(pgCode)) {
      return reply.status(400).send({ ok: false, error: { code: ERROR_CODES.VALIDATION, message: 'Dữ liệu gửi lên không hợp lệ' } });
    }
    const { statusCode } = err as FastifyError;
    const status = statusCode && statusCode < 500 ? statusCode : 500;
    if (status >= 500) req.log.error(err);
    return reply.status(status).send({
      ok: false,
      error: { code: status >= 500 ? ERROR_CODES.INTERNAL : ERROR_CODES.VALIDATION, message: status >= 500 ? 'Lỗi hệ thống' : err.message },
    });
  });

  app.setNotFoundHandler((req, reply) => {
    reply.status(404).send({ ok: false, error: { code: ERROR_CODES.NOT_FOUND, message: `Không có đường dẫn ${req.method} ${req.url}` } });
  });
}
