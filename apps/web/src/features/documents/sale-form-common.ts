/** Kiểu dữ liệu, cách tính dòng dùng chung của form phiếu bán. */

export interface Named { code: string; name: string }
export type FormDocType = 'sale' | 'sale_return' | 'purchase' | 'purchase_return' | 'transfer' | 'stock_adjustment';

/** Nhãn thẻ đầu phiếu và nhãn lý do theo loại phiếu. */
export const MAIN_TAB: Record<FormDocType, string> = { sale: 'Phiếu xuất', sale_return: 'Phiếu nhập trả', purchase: 'Phiếu nhập', purchase_return: 'Phiếu xuất trả', transfer: 'Phiếu chuyển kho', stock_adjustment: 'Phiếu điều chỉnh' };

export const REASON_LABEL: Record<FormDocType, string> = { sale: 'Lý do xuất', sale_return: 'Lý do nhập lại', purchase: 'Lý do nhập', purchase_return: 'Lý do xuất trả', transfer: 'Lý do chuyển', stock_adjustment: 'Lý do điều chỉnh' };

/**
 * Hai kiểu xem dòng hàng:
 *   'retail' (mặc định, quen thuộc) — Đơn giá bán cho khách (đã gồm thuế, trước chiết khấu), CK, Thành tiền khách trả;
 *            không có cột thuế. SL × Đơn giá − CK = Thành tiền.
 *   'tax'    — theo hoá đơn gửi thuế: Đơn giá sau chiết khấu, trước thuế; Thuế(%), Thuế VND; Thành tiền trước thuế; không có CK.
 * Chỉ khác cách hiển thị — số tiền hạch toán luôn là tiền trước thuế (đã trừ chiết khấu) + tiền thuế của từng dòng.
 */
export type ViewMode = 'retail' | 'tax';

export interface Reason extends Named { flags?: Record<string, unknown> | null }
export interface HistoryRow { id?: string; docNo: string; docDate: string; kind: string; method: string; amount: number; status: string }
export const STATUS_TEXT: Record<string, string> = { posted: 'Đã định khoản', pending: 'Chờ định khoản', error: 'Lỗi định khoản', cancelled: 'Đã huỷ' };
