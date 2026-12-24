/** Hạn thanh toán: ngày làm việc, đợt trả, tuổi nợ. */
import type { DayType, PaymentTerm, PDoc, TermBasis } from './types.js';
import { num } from './arithmetic.js';

/* ------------------------------------------------------------------ ngày */

/** Cộng ngày: workingDays = bỏ thứ 7, CN (workWeek mặc định T2–T6) và ngày nghỉ / lễ. */
export function addDays(date: string, n: number, opts: { workingDays?: boolean; holidays?: string[]; workWeek?: number[] } = {}): string {
  const d = new Date(`${date}T00:00:00Z`);
  if (!opts.workingDays) { d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  const week = opts.workWeek ?? [1, 2, 3, 4, 5];
  const off = new Set(opts.holidays ?? []);
  let left = n;
  while (left > 0) {
    d.setUTCDate(d.getUTCDate() + 1);
    const iso = d.toISOString().slice(0, 10);
    if (week.includes(d.getUTCDay()) && !off.has(iso)) left--;
  }
  return d.toISOString().slice(0, 10);
}

const WEEK: Record<DayType, number[]> = { working: [1, 2, 3, 4, 5], working6: [1, 2, 3, 4, 5, 6], calendar: [0, 1, 2, 3, 4, 5, 6] };
const isWorkday = (iso: string, holidays: Set<string>, week = WEEK.working) => week.includes(new Date(`${iso}T00:00:00Z`).getUTCDay()) && !holidays.has(iso);

/** Rơi vào ngày nghỉ / lễ thì sang ngày làm việc kế tiếp. */
export function nextWorkday(iso: string, holidays: string[] = [], week = WEEK.working): string {
  const off = new Set(holidays);
  let d = iso;
  for (let i = 0; i < 60 && !isWorkday(d, off, week); i++) d = addDays(d, 1);
  return d;
}

export const termDayType = (t: Pick<PaymentTerm, 'dayType' | 'workingDays'>): DayType => t.dayType ?? (t.workingDays ? 'working' : 'calendar');

/** Mốc tính hạn của phiếu theo điều khoản. */
export function termBaseDate(term: PaymentTerm, doc: Pick<PDoc, 'docDate' | 'invoice' | 'receivedDate'>): string {
  if (term.basis === 'invoice_date') return doc.invoice?.date || doc.docDate;
  if (term.basis === 'receipt_date' || term.basis === 'immediate') return doc.receivedDate || doc.docDate;
  return doc.docDate;
}

/** Hạn thanh toán của một phiếu theo điều khoản (undefined = công nợ cố định, không tính hạn từng phiếu). */
export function dueDateFor(term: PaymentTerm, doc: Pick<PDoc, 'docDate' | 'invoice' | 'receivedDate' | 'invoiceFix'>, holidays: string[] = []): string | undefined {
  if (term.basis === 'fixed') return undefined;
  const base = termBaseDate(term, doc);
  const type = termDayType(term);
  let due: string;
  if (term.basis === 'immediate' || term.basis === 'prepay') due = base;
  else if (term.monthDay) {
    const [y, m, d] = base.split('-').map(Number) as [number, number, number];
    const [yy, mm] = d <= term.monthDay ? [y, m] : m === 12 ? [y + 1, 1] : [y, m + 1];
    const last = new Date(Date.UTC(yy, mm, 0)).getUTCDate();
    due = `${yy}-${String(mm).padStart(2, '0')}-${String(Math.min(term.monthDay, last)).padStart(2, '0')}`;
  } else due = type === 'calendar' ? addDays(base, term.days) : addDays(base, term.days, { workingDays: true, holidays, workWeek: WEEK[type] });
  if (doc.invoiceFix?.from && doc.invoiceFix.to && doc.invoiceFix.to > doc.invoiceFix.from) due = addDays(due, daysBetween(doc.invoiceFix.from, doc.invoiceFix.to));
  if (term.payDays?.length) {
    // Ngày trả cố định của tháng trước / tháng của hạn / tháng sau: lấy ngày muộn nhất không trễ hơn hạn và không sớm hơn mốc.
    const days = [...term.payDays].sort((a, b) => a - b);
    const cands: string[] = [];
    const [y, m] = due.split('-').map(Number) as [number, number];
    for (const off of [-1, 0, 1]) {
      const t = new Date(Date.UTC(y, m - 1 + off, 1));
      const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
      for (const pd of days) cands.push(`${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(Math.min(pd, last)).padStart(2, '0')}`);
    }
    due = cands.filter((c) => c <= due && c >= base).pop() ?? cands.find((c) => c >= due) ?? due;
  }
  return nextWorkday(due, holidays, type === 'working6' ? WEEK.working6 : WEEK.working);
}

const TERM_BASIS_TEXT: Record<TermBasis, string> = { receipt_date: 'ngày nhận đủ hàng và hồ sơ', invoice_date: 'ngày hoá đơn', order_date: 'ngày đơn / phiếu', fixed: '', immediate: '', prepay: '' };

/** Điều khoản bằng chữ cho người đọc. */
export function termText(t: PaymentTerm): string {
  if (t.basis === 'fixed') return 'Công nợ cố định (duy trì số dư theo thoả thuận, không tính hạn từng phiếu)';
  if (t.basis === 'immediate') return 'Nhận hàng thanh toán ngay';
  if (t.basis === 'prepay') return 'Thanh toán trước khi giao hàng (đơn đặt phải ứng trước)';
  const type = termDayType(t);
  const head = t.monthDay ? `Trước ngày ${t.monthDay} hàng tháng (tính từ ${TERM_BASIS_TEXT[t.basis]})`
    : `${t.days} ngày ${type === 'calendar' ? 'lịch' : type === 'working6' ? 'làm việc (trừ CN, lễ)' : 'làm việc (trừ T7, CN, lễ)'} từ ${TERM_BASIS_TEXT[t.basis]}`;
  return head + (t.payDays?.length ? `; trả vào ngày ${t.payDays.join(', ')} hàng tháng` : '') + '; rơi vào ngày nghỉ thì sang ngày làm việc kế tiếp';
}

export const termFromRule = (r: Record<string, unknown>): PaymentTerm => ({
  basis: (r.basis as TermBasis) ?? 'invoice_date', days: num(r.days), workingDays: Boolean(r.workingDays), dayType: r.dayType as DayType | undefined,
  payDays: Array.isArray(r.payDays) && r.payDays.length ? (r.payDays as number[]).map(Number) : undefined, monthDay: r.monthDay ? num(r.monthDay) : undefined,
});

export const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/* ------------------------------------------------------------------ lịch trả nhiều đợt, tuổi nợ */

export interface InstallmentStatus { seq: number; dueDate: string; amount: number; paid: number; remaining: number; state: 'paid' | 'not_due' | 'due' | 'overdue'; daysOverdue: number }

/** Số đã trả rải vào các đợt theo thứ tự hạn (đợt sớm trả trước) → biết từng đợt đến hạn / quá hạn còn bao nhiêu. */
export function scheduleStatus(schedule: { seq: number; dueDate: string; amount: number }[], paidTotal: number, asOf: string): InstallmentStatus[] {
  let left = paidTotal;
  return [...schedule].sort((a, b) => a.dueDate.localeCompare(b.dueDate)).map((s) => {
    const paid = Math.min(s.amount, Math.max(0, left));
    left -= paid;
    const remaining = s.amount - paid;
    const d = daysBetween(s.dueDate, asOf);
    const state = remaining <= 0 ? 'paid' : d < 0 ? 'not_due' : d === 0 ? 'due' : 'overdue';
    return { ...s, paid, remaining, state, daysOverdue: state === 'overdue' ? d : 0 };
  });
}

export const AGING_BUCKETS = ['Chưa đến hạn', 'Đến hạn', 'Quá hạn 1–7 ngày', 'Quá hạn 8–15 ngày', 'Quá hạn 16–30 ngày', 'Quá hạn > 30 ngày'] as const;

export function agingBucket(dueDate: string, asOf: string): number {
  const d = daysBetween(dueDate, asOf);
  return d < 0 ? 0 : d === 0 ? 1 : d <= 7 ? 2 : d <= 15 ? 3 : d <= 30 ? 4 : 5;
}
