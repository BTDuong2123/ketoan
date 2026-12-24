/**
 * CÁC MẪU CHUẨN dùng chung nhiều màn — mỗi mẫu nhận dữ liệu đã chuẩn hoá, màn chỉ việc đổi chứng từ của mình sang dạng đó.
 * Sửa bố cục một mẫu ở đây là mọi màn dùng mẫu đó đổi theo.
 *
 *   CashForm    Phiếu thu 01-TT / Phiếu chi 02-TT       (ACC51, ACC52, MH03 trả tiền / chi phí, CN04…)
 *   StockForm   Phiếu nhập kho 01-VT / xuất kho 02-VT   (BH10, BH11, BH06, MH03 nhập mua / xuất quà…)
 *   UncForm     Ủy nhiệm chi                            (ACC53, MH03, Q2, CN05)
 *   BillForm    Phiếu giấy cuộn 80mm                    (BH10, BH11, MH03 trả hàng)
 *   LedgerForm  Sổ / báo cáo dạng bảng nhiều trang      (sổ kế toán, công nợ, quỹ, kho, thuế…)
 */

export { CASH_SIGNS, AccSide, CashForm, TwoCopies, UncForm, type AccAmount, type CashData, type UncParty, type UncData } from './cash-forms';
export { StockForm, BillForm, type StockLine, type StockData, type BillData } from './stock-forms';
export { BOOK_SIGNS, LedgerForm, type LedgerCol, type LedgerExtra, type LedgerData } from './ledger-form';
