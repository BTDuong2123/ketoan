/**
 * BỘ MÁY MUA HÀNG — hàm thuần (không gọi mạng, không cơ sở dữ liệu), dùng chung cho máy chủ (apps/api/src/domains/purchasing)
 * và giao diện (tính tức thời khi sửa phiếu): hai phía ra đúng một con số. Thiết kế: docs/business/08-purchasing.md.
 * Nhập: '@ketoan/contracts/purchasing'.
 *
 *   computeDoc      tính phiếu: CK dòng (bậc SL / %), CK đơn (% / tiền, phân bổ theo giá trị), tách thuế (giá gồm hay chưa VAT),
 *                   quà chia giá vào giá vốn, giá vốn thực tế từng mã, tổng phải trả, CKTT dự kiến, hạn thanh toán
 *   checkDoc        cảnh báo: lệch giá, vượt hạn mức, thiếu / thừa quà, trùng hoá đơn, lệch tổng hoá đơn, thiếu lô / cận date
 *   creditStatus    nợ hiện tại + đơn đang mở + phiếu này so với hạn mức NCC / nhãn / chi nhánh
 *   ckttFor         chiết khấu thanh toán khi trả: đúng hạn mới được hưởng
 *   rebateFor       thưởng cuối kỳ: theo bậc doanh số, theo chỉ tiêu (% hoàn thành), theo giai đoạn
 *   allocate        phân bổ một khoản (chi phí, thưởng) theo giá trị hoặc số lượng, tổng khớp tới đồng
 *   postingFor      bút toán xem trước (Nợ / Có) theo bảng hạch toán
 *   addDays         cộng ngày làm việc (trừ cuối tuần, ngày nghỉ / lễ) hoặc ngày lịch
 */
import type { PDoc } from './types.js';
import { num, TAX_RATE } from './arithmetic.js';

export { PURCHASE_KINDS, POLICY_LABEL, RULE_HINT, type LineType, type PurchaseKind, type DocStatus, type PLine, type TermBasis, type DayType, type PaymentTerm, type PDoc, type Product, type Partner, type PolicyKind, type Scope, type Policy } from './types.js';
export { policiesFor, tradeDiscountMin, tradeDiscountReady, canRepeat, isRepeat, tradeTimes, giftQty, giftItemsOf, giftFlags, giftMatches, type GiftItem, type GiftMatch } from './gifts.js';
export { TAX_RATE } from './arithmetic.js';
export { addDays, nextWorkday, termDayType, termBaseDate, dueDateFor, termText, termFromRule, daysBetween, scheduleStatus, AGING_BUCKETS, agingBucket, type InstallmentStatus } from './payment-terms.js';
export { policyApplies, findPolicy, itemDiscountFor, pickTier, STACK_KINDS, isExclusive, exclusiveBySku, policiesForSku, allocate, computeDoc, paymentDiscountFor, type ItemDiscount, type ApplyMode, type ExclusiveHit, type LineCalc, type TraceItem, type DocCalc } from './discounts.js';
export { creditStatus, giftPlan, checkDoc, EXPIRY_MARKS, expiryState, fefoCheck, threeWayMatch, splitStockSold, type CreditStatus, type Level, type Check, type PriceRow, type CheckCtx, type GiftPlanRow, type LotStock, type MatchRow } from './checks.js';
export { rebateFor, ACC, giftLineValue, moneyAccountOf, postingFor, type RebateResult, type Entry, type Accounts } from './accounting-entries.js';

export const COST_TYPES: Record<NonNullable<PDoc['costType']>, string> = { freight: 'Vận chuyển', handling: 'Bốc xếp', storage: 'Lưu kho, thuê kho', insurance: 'Bảo hiểm hàng hoá', inspection: 'Kiểm định, kiểm nghiệm', other: 'Chi phí mua khác' };

/** Thuế của phiếu chỉ có số tiền (chi phí, thưởng). */
export const amountTax = (d: Pick<PDoc, 'amount' | 'taxCode'>) => Math.round((num(d.amount) * (TAX_RATE[d.taxCode ?? ''] ?? 0)) / 100);
