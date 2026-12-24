/** Kiểu dữ liệu, cột dùng chung của các mẫu sổ tài khoản. */
import { date } from '@/lib/format';
import { BOOK_SIGNS, mb, type LedgerCol, type LedgerExtra, type Sign } from '@/components/print';

export type LedgerKind = 'detail' | 'ledger' | 'partner' | 'cash';

export interface LedgerLine {
  postingDate: string; docNo: string; docType?: string; invoiceNo: string | null; description: string; accountCode: string; counterAccounts: string;
  partnerCode: string | null; partnerName: string | null; branchCode: string; debit: number; credit: number; balanceDebit: number; balanceCredit: number;
}

/** Một sổ đã xem trên màn: điều kiện lọc + số liệu máy chủ trả. */
export interface LedgerSheet {
  kind: LedgerKind; code: string; title: string; from: string; to: string; branchCodes: string; partnerCode?: string;
  account: { code: string; name: string };
  opening: { debit: number; credit: number }; closing: { debit: number; credit: number }; totals: { debit: number; credit: number };
  rows: LedgerLine[];
}

export type Col = LedgerCol<LedgerLine>;
export const branchOf = (s: LedgerSheet) => (s.branchCodes && !s.branchCodes.includes(',') ? s.branchCodes : undefined);
export const bal = (b: { debit: number; credit: number }) => b.debit - b.credit;
export const accText = (s: LedgerSheet) => `${s.account.code} — ${s.account.name}`;

/** Đối tượng đã lọc: mã + tên (lấy tên từ dòng sổ). */
export const partnerText = (s: LedgerSheet) => {
  if (!s.partnerCode) return '';
  const name = s.rows.find((r) => r.partnerCode === s.partnerCode)?.partnerName;
  return name ? `${s.partnerCode} — ${name}` : s.partnerCode;
};

export const descOf = (r: LedgerLine, partner = true) => <>{r.description}{partner && r.partnerName ? <i> — {r.partnerName}</i> : null}</>;
export const SIGNS_LAP_BIEU: Sign[] = [{ title: 'Người lập biểu' }, ...BOOK_SIGNS.slice(1)];

/* Cột hay dùng */
export const cNgayGs: Col = { key: 'ngs', h: 'Ngày, tháng ghi sổ', w: 64, center: true, v: (r) => date(r.postingDate) };

export const cSoCt: Col = { key: 'so', h: 'Số hiệu', group: 'Chứng từ', w: 92, v: (r) => r.docNo };
export const cNgayCt: Col = { key: 'nct', h: 'Ngày, tháng', group: 'Chứng từ', w: 64, center: true, v: (r) => date(r.postingDate) };
export const cDu: Col = { key: 'du', h: 'TK đối ứng', w: 66, center: true, v: (r) => r.counterAccounts };
export const cNo = (group: string, h = 'Nợ'): Col => ({ key: 'n', h, group, w: 96, num: true, v: (r) => mb(r.debit), sum: (r) => r.debit });
export const cCo = (group: string, h = 'Có'): Col => ({ key: 'c', h, group, w: 96, num: true, v: (r) => mb(r.credit), sum: (r) => r.credit });
export const cDuNo: Col = { key: 'dn', h: 'Nợ', group: 'Số dư', w: 100, num: true, v: (r) => mb(r.balanceDebit) };
export const cDuCo: Col = { key: 'dc', h: 'Có', group: 'Số dư', w: 100, num: true, v: (r) => mb(r.balanceCredit) };

/** Dòng số dư đầu / cuối kỳ đặt vào hai cột (Nợ, Có) cho trước. */
export const balRow = (label: string, b: { debit: number; credit: number }, kn: string, kc: string): LedgerExtra => ({ label, strong: true, cells: { [kn]: mb(b.debit), [kc]: mb(b.credit) } });
