/** Kiểu dữ liệu, chỉ tiêu nhập tay của tờ khai GTGT. */

/* ------------------------------------------------------------------ ACC66 tờ khai thuế GTGT */
export const MANUAL = ['21', '22', '23a', '24a', '25', '32b', '34a', '37', '38', '39a', '40b', '42'] as const;

export type Manual = Partial<Record<(typeof MANUAL)[number], number>>;
interface FormLine { seq: string; name: string; value?: string; tax?: string; bold?: boolean }
export interface TaxSupplement { rows: { code: string; name: string; declared: number; adjusted: number; diff: number }[]; payableIncrease: number; payableDecrease: number; carriedDiff: number; deadline: string; payDate: string; lateDays: number; lateRate: number; lateInterest: number }
export interface SavedReturn { periodKind: 'month' | 'quarter'; year: number; period: number; label: string; scope: string; status: 'draft' | 'final'; revision: number; lateInterest: number; payable: number; carried: number; outputTax: number; deductible: number; updatedBy: string; updatedAt: string }

export interface VatData {
  form: FormLine[]; label: string; from: string; to: string; scope: string;
  values: Record<string, number>; auto: Record<string, number>; manual: Manual;
  saved: { status: 'draft' | 'final'; revision: number; values: Record<string, number>; updatedBy: string; updatedAt: string } | null;
  revisions: { revision: number; status: string; values: Record<string, number>; supplement: TaxSupplement | null; updatedBy: string; updatedAt: string }[];
  deadline: string;
  previous: { status: string; carried43: number | null } | null;
  breakdown: { direction: string; group: string; rate: number; amount: number; tax: number; invoices: number; line: string }[];
  reduced: { rows: { name: string; amount: number; rateBefore: number; rateAfter: number; tax: number; reducedTax: number }[]; totals: { amount: number; tax: number; reducedTax: number } };
  bigPurchases: { invoiceNo: string; serial: string; date: string; seller: string; taxCode: string; docNo: string; branchCode: string; total: number; tax: number }[];
  ledger: { input: number; output: number; carried: number; inputDiff: number; outputDiff: number };
}
