/**
 * Màn hình tải khi mở lần đầu: mỗi màn thành một gói JS riêng, vào phần mềm không phải tải cả các màn chưa dùng.
 * Dùng trong pages.tsx và phan-he/<tên>/routes.tsx: const KhoPage = lazyPage(() => import('./kho/KhoPage'), 'KhoPage');
 * Khung chờ (Suspense) và khung chặn lỗi (ErrorBoundary) đặt một lần ở layout/TabWorkspace.tsx.
 */
import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyPage<M extends Record<K, ComponentType<any>>, K extends string>(load: () => Promise<M>, name: K): LazyExoticComponent<M[K]> {
  return lazy(async () => ({ default: (await load())[name] }));
}
