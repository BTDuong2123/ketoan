/** Kiểm tra bút toán trước khi ghi sổ và dấu vân tay nội dung. */
import { createHash } from 'node:crypto';
import { toCents, fromCents } from '@ketoan/contracts';
import type { Account } from '../../db/types.js';
import { Errors } from '../../core/errors.js';
import type { DraftEntry } from './ledger.types.js';

/** Tiền tố số bút toán: BT26-0000001. */
export const ENTRY_PREFIX = 'BT';

/** Tài khoản có tách số dư theo đối tượng không. */
export function tracksPartner(a: Account): boolean {
  return a.track_partner || a.is_debt || a.normal_side === 'both';
}

export function validateLines(entry: DraftEntry, accounts: Map<string, Account>): void {
  if (!entry.lines.length) throw Errors.posting('Bút toán không có dòng nào');
  let debit = 0;
  let credit = 0;
  const problems: string[] = [];
  entry.lines.forEach((l, i) => {
    const d = toCents(l.debit);
    const c = toCents(l.credit);
    // Số âm chỉ hợp lệ ở bút toán đảo (phương pháp ghi số âm).
    if ((d < 0 || c < 0) && !entry.isReversal) problems.push(`Dòng ${i + 1}: số tiền âm`);
    // Dòng theo mặt hàng (khuyến mãi, thuế 0%, giá vốn chưa tính) và dòng chờ giá vốn được ghi số 0 (migration 0060).
    const zeroOk = d === 0 && c === 0 && Boolean(l.costFill || l.productSku);
    if ((d === 0) === (c === 0) && !zeroOk) problems.push(`Dòng ${i + 1}: phải có đúng một bên Nợ hoặc Có`);
    debit += d;
    credit += c;
    const acc = accounts.get(l.accountCode);
    if (!acc) problems.push(`Tài khoản ${l.accountCode} không có trong danh mục`);
    else {
      if (!acc.is_active) problems.push(`Tài khoản ${l.accountCode} đã ngừng sử dụng`);
      if (!acc.is_posting) problems.push(`Tài khoản ${l.accountCode} là tài khoản tổng hợp, hãy dùng tài khoản chi tiết`);
      if ((acc.track_partner || acc.is_debt) && !l.partnerId) problems.push(`Tài khoản ${l.accountCode} bắt buộc phải chọn đối tượng`);
    }
  });
  if (problems.length) throw Errors.posting('Bút toán không hợp lệ', [...new Set(problems)]);
  if (debit !== credit) throw Errors.unbalanced(undefined, { debit: fromCents(debit), credit: fromCents(credit) });
}

/**
 * Dấu vân tay nội dung của bút toán: mọi thứ in lên sổ (chi nhánh, loại / số chứng từ, hoá đơn, ngày, lý do, đối tượng,
 * diễn giải, từng dòng Nợ / Có kèm tài khoản, đối tượng, thuế, mặt hàng, chiều), KHÔNG gồm phiên bản chứng từ.
 * Định khoản lại giữ nguyên bút toán đang có hiệu lực cùng dấu vân tay (xem postingService.post, ctx.reuse).
 */
export function entryContentHash(entry: DraftEntry): string {
  const body = {
    b: entry.branchId, t: entry.docType, n: entry.docNo, i: entry.invoiceNo ?? null, d: entry.docDate, p: entry.postingDate,
    r: entry.reasonCode ?? null, o: entry.partnerId ?? null, s: entry.description,
    l: entry.lines.map((l) => [l.accountCode, toCents(l.debit), toCents(l.credit), l.pairNo, l.part, l.partnerId ?? null, l.taxCode ?? null, l.productSku ?? null, l.description ?? '', l.sourceLineKey ?? null, sortKeys(l.dims ?? {}), ...(l.costFill ? [l.costFill] : [])]),
  };
  return createHash('sha256').update(JSON.stringify(body)).digest('hex');
}

/**
 * Dấu vân tay PHẦN SỐ LIỆU (migration 0062): như entryContentHash nhưng BỎ thông tin đầu — số chứng từ, số hoá đơn, lý do,
 * đối tượng ở đầu, diễn giải. Trùng phần này mà khác content_hash = chỉ thông tin đầu đổi (ví dụ vừa phát hành hoá đơn) →
 * cập nhật tại chỗ, không đảo bút toán.
 */
export function entryBodyHash(entry: DraftEntry): string {
  const body = {
    b: entry.branchId, t: entry.docType, d: entry.docDate, p: entry.postingDate,
    l: entry.lines.map((l) => [l.accountCode, toCents(l.debit), toCents(l.credit), l.pairNo, l.part, l.partnerId ?? null, l.taxCode ?? null, l.productSku ?? null, l.description ?? '', l.sourceLineKey ?? null, sortKeys(l.dims ?? {}), ...(l.costFill ? [l.costFill] : [])]),
  };
  return createHash('sha256').update(JSON.stringify(body)).digest('hex');
}

function sortKeys(o: Record<string, unknown>): [string, unknown][] {
  return Object.keys(o).sort().map((k) => [k, o[k]]);
}
