/** Kiểu dữ liệu, thành phần nhỏ dùng chung của màn Kết chuyển. */
import { today } from '@/lib/format';
import { Money, Alert } from '@/components/ui';

export type StaleReason = 'data' | 'opening' | 'rules';
export interface Residual { account: string; balance: number; reason: 'no-rule' | 'prior-period' }
interface Sources { asOf: string; entryCount: number; byAccount: { account: string; debit: number; credit: number }[] }

export interface Run {
  id: string; docKey: string; docNo: string; docDate: string; period: string; kind: 'month' | 'year-end'; branchCode: string; branchName: string; total: number; profit: number | null;
  status: string; version: number; postedAt: string | null; rulesVersion: number | null; sources: Sources | null; residuals: Residual[]; staleReasons: StaleReason[];
  createdBy: string; description: string;
}

export interface RunResult { branchCode: string; period: string; status: 'posted' | 'empty' | 'blocked' | 'error'; docNo?: string; lines: number; total: number; profit: number | null; residuals: Residual[]; blockers?: string[]; cascaded?: boolean; message?: string }

const STALE_LABEL: Record<StaleReason, string> = {
  data: 'số liệu trong kỳ đã đổi',
  opening: 'số dư đầu 911 đã đổi (kỳ trước kết chuyển lại / huỷ)',
  rules: 'bút toán kết chuyển mẫu đã sửa',
};

export const staleText = (reasons: StaleReason[]) => reasons.map((r) => STALE_LABEL[r]).join('; ');
export const monthText = (p: string) => `${p.slice(5, 7)}/${p.slice(0, 4)}`;

/** Tài khoản doanh thu, chi phí, 911 còn số dư sau kết chuyển. */
export function Residuals({ rows }: { rows: Residual[] }) {
  if (!rows.length) return null;
  return (
    <Alert tone="warn" style={{ margin: '0 16px 12px' }}>
            Sau kết chuyển còn số dư:{' '}
            {rows.map((r, i) => (
              <span key={r.account}>
                {i > 0 && ', '}<b className="mono">{r.account}</b> {r.balance > 0 ? 'dư Nợ' : 'dư Có'} <Money value={Math.abs(r.balance)} blankZero={false} />
                {' '}({r.reason === 'no-rule' ? 'chưa có bước kết chuyển' : 'số dư từ trước kỳ'})
              </span>
            ))}
            . Khai thêm bước ở nút "Bút toán kết chuyển mẫu" hoặc kiểm tra số dư đầu kỳ.
          </Alert>
  );
}

/** Tháng trước tháng hiện tại, dạng YYYY-MM (kỳ thường cần kết chuyển). */
export function lastMonth(): string {
  const [y, m] = today().split('-').map(Number) as [number, number];
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}

export function ProfitText({ value }: { value: number | null }) {
  if (value === null) return <span className="muted">—</span>;
  return <span className={value < 0 ? 'neg' : ''} style={{ fontWeight: 700 }}>{value < 0 ? 'Lỗ ' : 'Lãi '}<Money value={Math.abs(value)} blankZero={false} /></span>;
}

export const STATUS_TEXT: Record<string, string> = { posted: 'Đã ghi sổ', cancelled: 'Đã huỷ', pending: 'Chờ ghi sổ', error: 'Lỗi' };
export interface FiscalPeriod { id: string; year: number; month: number; startDate: string; endDate: string }
