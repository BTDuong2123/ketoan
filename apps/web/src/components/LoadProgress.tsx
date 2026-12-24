/**
 * Thanh tiến độ cho báo cáo nặng: chạy suốt lúc máy chủ đang tính, đếm giây, có nút Huỷ (cắt yêu cầu qua AbortSignal của
 * react-query). Máy chủ không báo được % nên thanh chạy liên tục — số giây cho biết còn đang làm, không treo.
 * Xong thì hiện "Xong trong x giây · n dòng" để người dùng biết lần tìm vừa rồi tốn bao lâu.
 */
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui';

export function LoadProgress({ loading, rowCount, onCancel, notSearched }: { loading: boolean; rowCount?: number; onCancel?: () => void; notSearched?: boolean }) {
  const [seconds, setSeconds] = useState(0);
  const startedAt = useRef<number | null>(null);
  const [xong, setXong] = useState<number | null>(null);
  useEffect(() => {
    if (!loading) {
      if (startedAt.current !== null) setXong((Date.now() - startedAt.current) / 1000);
      startedAt.current = null;
      return;
    }
    startedAt.current = Date.now();
    setSeconds(0);
    setXong(null);
    const t = setInterval(() => setSeconds(Math.floor((Date.now() - (startedAt.current ?? Date.now())) / 1000)), 500);
    return () => clearInterval(t);
  }, [loading]);

  if (notSearched && !loading) return <div className="load-progress load-progress-hint">Chọn kỳ, chi nhánh, mã kho rồi bấm <b>Tìm kiếm</b> — báo cáo chỉ chạy khi bấm (dữ liệu nhiều chi nhánh có thể mất vài chục giây).</div>;
  if (loading) {
    return (
      <div className="load-progress">
        <div className="load-progress-bar"><span /></div>
        <div className="load-progress-row">
          <span>Đang tính… <b>{seconds}</b> giây{seconds >= 20 ? ' — dữ liệu lớn, vui lòng chờ hoặc thu hẹp chi nhánh / kho / kỳ' : ''}</span>
          {onCancel && <Button type="button" size="xs" onClick={onCancel}>Huỷ</Button>}
        </div>
      </div>
    );
  }
  if (xong === null) return null;
  return <div className="load-progress load-progress-done">Xong trong {xong.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} giây{rowCount !== undefined ? ` · ${rowCount.toLocaleString('vi-VN')} dòng` : ''}</div>;
}
