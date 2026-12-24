/** Kiểu cột dùng chung: ngày giờ, số thập phân, JSON. */
import type { ColumnType } from 'kysely';

export type Timestamp = ColumnType<Date, Date | string, Date | string>;

/** Thời điểm có giá trị mặc định (now()) — không bắt buộc khi insert. */
export type TimestampDefault = ColumnType<Date, Date | string | undefined, Date | string>;

export type DateOnly = ColumnType<string, string, string>;
export type Numeric = ColumnType<string, number | string, number | string>;

/** Cột jsonb: đọc ra object, ghi vào bằng chuỗi JSON (JSON.stringify). */
export type Json<T = Record<string, unknown>> = ColumnType<T, string, string>;

/** Cột jsonb có giá trị mặc định. */
export type JsonDefault<T = Record<string, unknown>> = ColumnType<T, string | undefined, string>;

/** Cột jsonb cho phép NULL. */
export type JsonNullable<T = Record<string, unknown>> = ColumnType<T | null, string | null, string | null>;
