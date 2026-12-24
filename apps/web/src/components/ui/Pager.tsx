import { Button } from './Button';

/** Phân trang đơn giản. */
export function Pager({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className="pager">
      <span>{total.toLocaleString('vi-VN')} bản ghi</span>
      <Button size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>‹ Trước</Button>
      <span>Trang {page}/{pages}</span>
      <Button size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>Sau ›</Button>
    </div>
  );
}
