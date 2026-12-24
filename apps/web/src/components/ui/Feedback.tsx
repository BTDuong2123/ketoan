/** Trạng thái đang tải / không có dữ liệu. */
export function Loading({ text = 'Đang tải…' }: { text?: string }) {
  return <div className="empty">{text}</div>;
}

export function Empty({ text = 'Không tìm thấy bản ghi nào thỏa mãn điều kiện' }: { text?: string }) {
  return <div className="empty">{text}</div>;
}
