/** Kiểu dữ liệu phiếu mua, chính sách. */

/* ------------------------------------------------------------------ kiểu dữ liệu */

export type LineType = 'buy' | 'gift_seller' | 'gift_consumer';

export type PurchaseKind = 'order' | 'receipt' | 'return' | 'exchange' | 'gift_in' | 'gift_out' | 'cost' | 'rebate' | 'prepayment' | 'payment';
export const PURCHASE_KINDS: PurchaseKind[] = ['order', 'receipt', 'return', 'exchange', 'gift_in', 'gift_out', 'cost', 'rebate', 'prepayment', 'payment'];
export type DocStatus = 'draft' | 'pending_approval' | 'approved' | 'cancelled';

export interface PLine {
  lineKey: string;
  sku: string;
  name: string;
  unit: string;
  qty: number;
  /** Đơn giá (gồm VAT nếu doc.priceIncludesVat). Dòng quà: 0. */
  price: number;
  discountPct?: number;
  discountAmt?: number;
  taxCode: string;
  lineType: LineType;
  lotNo?: string;
  expDate?: string;
  mfgDate?: string;
  /** Chương trình KM của dòng quà (đối chiếu quà theo chương trình). */
  program?: string;
  /** Dòng quà phần mềm tự thêm theo chương trình: SL tự chạy theo hàng mua; người dùng sửa SL thì thôi tự chạy (false). */
  autoGift?: boolean;
  /** Nhãn hàng của mặt hàng — luôn lấy từ danh mục mặt hàng (máy chủ ghi lại khi lưu), không nhập tay. */
  brandCode?: string;
  /** Phiếu đổi hàng: dòng trả đi (out) / nhận về (in). */
  dir?: 'out' | 'in';
  /** Ghi chú dòng (đơn đặt gửi NCC: tự điền từ ghi chú mặt hàng của NCC). */
  note?: string;
  /** Quy cách: số ĐVT nhỏ nhất trong một thùng (in đơn, làm tròn SL). */
  pack?: number;
  /** Mã / tên hàng bên NCC. */
  supplierSku?: string;
  supplierName?: string;
  /** Mã vạch (in đơn gửi NCC). */
  barcode?: string;
  /** Dòng hàng mới chưa có mã trong danh mục (đơn đặt): có mã thì gắn sku sau. */
  newItem?: boolean;
  /** Phiếu nhập lập từ đơn: khoá dòng của đơn (gắn mã hàng mới thì ghi ngược vào đơn). */
  refLineKey?: string;
  /** Số liệu tồn lúc lập đơn đặt (phân tích đặt hàng) — để in đơn, không vào sổ. */
  /** Họ mã của dòng (lập từ phân tích đặt hàng): mã cha + mã con đuôi Z / Q / K / M / T / B… và số liệu từng mã lúc lập đơn. */
  family?: { sku: string; kind: string; warehouseStock: number; shopStock: number; shopSales: number; onOrder: number; maxWarehouse?: number; maxShop?: number; inTransit?: number; prevMonthSales?: number }[];
  stockInfo?: { need?: number; warehouseStock?: number; onOrder?: number; prevMonthSales?: number; shopSales?: number; maxWarehouse?: number; inTransit?: number; maxShop?: number; shopStock?: number };
}

/**
 * Điều khoản thanh toán (theo các hợp đồng thực tế):
 *  - basis: tính từ ngày nhận đủ hàng + hồ sơ hợp lệ (receipt_date) / ngày hoá đơn / ngày đơn; fixed = công nợ cố định
 *    (không tính hạn từng phiếu); immediate = nhận hàng trả ngay; prepay = trả trước khi giao (đơn đặt phải ứng trước).
 *  - dayType: working = ngày làm việc T2–T6 trừ lễ; working6 = T2–T7 (chỉ trừ CN và lễ); calendar = ngày lịch. Hạn rơi vào
 *    ngày nghỉ / lễ thì sang ngày làm việc kế tiếp. workingDays giữ cho dữ liệu cũ (true = working).
 *  - payDays: chỉ trả vào các ngày cố định trong tháng (vd 5, 15, 25) — lấy ngày trả gần nhất không trễ hơn hạn.
 *  - monthDay: trả trước ngày N hàng tháng — nhận trước / đúng ngày N thì hạn ngày N tháng đó, sau ngày N thì ngày N tháng sau.
 */
export type TermBasis = 'receipt_date' | 'invoice_date' | 'order_date' | 'fixed' | 'immediate' | 'prepay';

export type DayType = 'working' | 'working6' | 'calendar';
export interface PaymentTerm { basis: TermBasis; days: number; workingDays: boolean; dayType?: DayType; payDays?: number[]; monthDay?: number }

export interface PDoc {
  id: string;
  kind: PurchaseKind;
  status: DocStatus;
  docNo: string;
  docDate: string;
  branchCode: string;
  partnerCode: string;
  /** Nhãn hàng chính của phiếu — TỰ SUY từ nhãn các dòng (nhãn chiếm giá trị lớn nhất), không nhập tay. Phiếu không có dòng
   *  hàng (thưởng theo nhãn) mang nhãn của chính sách. */
  brandCode?: string;
  priceIncludesVat: boolean;
  invoice?: { no: string; serial?: string; date: string; total?: number };
  orderDiscount?: { pct?: number; amount?: number };
  /** CK trên đơn chỉ chia vào các dòng này (lineKey) — chốt lúc duyệt khi có mã đang áp riêng chương trình khác. Trống = mọi dòng mua. */
  orderDiscountLines?: string[];
  term?: PaymentTerm;
  paymentDiscount?: { pct: number };
  lines: PLine[];
  /** Lịch trả nhiều đợt (trống = một đợt theo hạn). */
  schedule?: { seq: number; dueDate: string; amount: number }[];
  /** Phiếu chi / ứng trước: số tiền; chi phí / thưởng: số tiền trước thuế cần phân bổ. */
  amount?: number;
  /** Trả tiền / ứng trước: chuyển khoản hay tiền mặt. */
  method?: 'bank' | 'cash';
  /** Trả tiền / ứng trước / chênh lệch đổi hàng: tài khoản tiền cụ thể (vd ngân hàng khác 11210002); trống = tài khoản mặc định theo cài đặt. */
  moneyAccount?: string;
  /** Trả tiền: chiết khấu thanh toán được hưởng (Nợ 3312 / Có 515), đã kiểm đúng hạn. */
  paymentDiscountAmount?: number;
  /** Chi phí / thưởng: loại thuế đầu vào của hoá đơn (dịch vụ, hoá đơn điều chỉnh giảm); trống = không thuế. */
  taxCode?: string;
  /** Chi phí mua hàng: loại chi phí. */
  costType?: 'freight' | 'handling' | 'storage' | 'insurance' | 'inspection' | 'other';
  /** Chi phí / thưởng: tiêu thức phân bổ vào các mã hàng. */
  basis?: 'value' | 'qty';
  /** Thưởng: chính sách + kỳ đã tính (chặn tính trùng). */
  rebate?: { policyCode: string; period: string; base: number; rate: number; detail: string[] };
  /** Chi phí / thưởng: phần phân bổ theo mã hàng (máy chủ tính lúc lưu). */
  allocation?: { sku: string; name?: string; amount: number }[];
  refIds?: string[];
  /** Đổi hàng khác giá trị: chênh lệch xử lý bằng bù trừ công nợ / thanh toán bổ sung / hoàn tiền. */
  settle?: 'offset' | 'pay' | 'refund';
  /** Quà: nguồn (chương trình NCC / NCC tặng ngoài hợp đồng / công ty tự mua), có hoá đơn VAT hay không. */
  gift?: { source: 'supplier_program' | 'supplier_extra' | 'self_buy'; program?: string; hasVat: boolean };
  /** Lý do trả / đổi (lỗi, cận date, sai quy cách…). */
  reason?: string;
  override?: { by: string; at: string; reason: string };
  /** Phiếu nhập mua NGOÀI ĐƠN (không theo đơn đặt nào — ngoại lệ được phép): lý do bắt buộc khi duyệt; by / at = người duyệt;
   *  reviewed* = kế toán đã rà soát riêng (lọc "Nhập ngoài đơn", việc cần làm ở trang Quy trình). */
  outsideOrder?: { reason: string; by?: string; at?: string; reviewedBy?: string; reviewedAt?: string; reviewNote?: string };
  /** Mã chính sách BỎ trên phiếu này (bỏ tích ở bảng khuyến mại: NCC hết quà, không cho CK lần này…) — mọi phép tính bỏ qua. */
  skipPolicies?: string[];
  /** Ngày nhận đủ hàng và hồ sơ giao hàng hợp lệ — mốc tính hạn thanh toán theo hợp đồng (trống = ngày phiếu). */
  receivedDate?: string;
  /** Hoá đơn sai phải điều chỉnh: hạn thanh toán lùi đúng số ngày từ lúc báo sai (from) đến lúc nhận hoá đơn đúng (to). */
  invoiceFix?: { from: string; to: string };
  note?: string;
  createdAt?: string;
  /** Đơn đặt: ngân sách mua được cấp (chỉ để ước lượng còn / vượt). */
  budget?: number;
  /** Đơn đặt: ngày giao, giao tại kho. */
  deliveryDate?: string;
  deliveryWarehouse?: string;
  /** Phân kho của phiếu hàng (nhập, trả, đổi, quà): mọi dòng đi theo kho này; trống → kho mặc định của chi nhánh (máy chủ điền khi lưu). */
  warehouseCode?: string;
}

export interface Product { sku: string; name: string; unit: string; brandCode: string; groupCode?: string; taxCode: string; trackLot?: boolean; isGiftItem?: boolean; giftValue?: number }
export interface Partner { code: string; name: string; taxCode?: string; group?: string; address?: string; openingDebt?: number }

export type PolicyKind = 'trade_discount' | 'item_discount' | 'qty_tier' | 'payment_discount' | 'promo_gift' | 'period_rebate' | 'target_rebate' | 'stage_rebate'
  | 'credit_limit' | 'payment_term' | 'supply_target' | 'lot_tracking' | 'gift_budget' | 'contract';

export interface Scope { partnerCode?: string; brandCode?: string; sku?: string; branchCode?: string }

export interface Policy {
  /** Người tạo / sửa và thời điểm (máy chủ điền khi đọc). */
  createdBy?: string; createdAt?: string; updatedBy?: string; updatedAt?: string;
  id: string;
  code: string;
  kind: PolicyKind;
  name: string;
  scope: Scope;
  validFrom?: string;
  validTo?: string;
  priority?: number;
  isActive: boolean;
  /** Khuôn theo kind — xem RULE_HINT. */
  rule: Record<string, unknown>;
}

export const POLICY_LABEL: Record<PolicyKind, string> = {
  trade_discount: 'Chiết khấu thương mại trên đơn',
  item_discount: 'Chiết khấu theo mã hàng (bảng nhiều mã)',
  qty_tier: 'Chiết khấu theo bậc số lượng',
  payment_discount: 'Chiết khấu thanh toán (CKTT)',
  promo_gift: 'Khuyến mại mua X tặng Y',
  period_rebate: 'Thưởng doanh số theo kỳ',
  target_rebate: 'Thưởng theo chỉ tiêu nhãn',
  stage_rebate: 'Thưởng theo giai đoạn trong tháng',
  credit_limit: 'Hạn mức công nợ',
  payment_term: 'Điều khoản thanh toán',
  supply_target: 'Chỉ tiêu cung ứng theo chi nhánh',
  lot_tracking: 'Theo dõi lô / hạn dùng',
  gift_budget: 'Ngân sách quà tặng theo chương trình',
  contract: 'Hợp đồng mua bán',
};

/** Khuôn rule từng loại (giao diện hiện gợi ý, máy chủ kiểm bằng zod). */
export const RULE_HINT: Record<PolicyKind, string> = {
  trade_discount: '{ "pct": 7 }  hoặc  { "amount": 2000000 }',
  item_discount: '{ "items": [ { "sku": "130181002", "pct": 3 }, { "sku": "140181001", "amount": 500, "unit": "Hộp", "minQty": 48 } ] }',
  qty_tier: '{ "tiers": [ { "from": 0, "pct": 0 }, { "from": 50, "pct": 3 }, { "from": 100, "pct": 5 }, { "from": 200, "pct": 7 } ] }',
  payment_discount: '{ "pct": 2 }',
  promo_gift: '{ "splitIntoCost": true, "items": [{ "sku": "140181006", "buyQty": 1, "buyUnit": "Thùng", "giftSku": "", "getQty": 2, "getUnit": "Hộp", "repeat": true, "apply": "exclusive" }] }',
  period_rebate: '{ "period": "month", "tiers": [ { "from": 200000000, "pct": 2 }, { "from": 300000000, "pct": 3 } ] }',
  target_rebate: '{ "period": "month", "target": 500000000, "tiers": [ { "fromPct": 100, "pct": 2 }, { "fromPct": 110, "pct": 3 } ] }',
  stage_rebate: '{ "mode": "stage", "stages": [ { "from": 1, "to": 10, "min": 100000000, "pct": 1 }, … ] }',
  credit_limit: '{ "limit": 600000000, "warnPct": 90, "branches": { "CN-ND": 500000000 } }',
  payment_term: '{ "basis": "invoice_date", "days": 10, "workingDays": true }',
  supply_target: '{ "period": "2026-10", "branches": { "CN-ND": 600000000, "CN-PT": 700000000 } }',
  lot_tracking: '{ "required": true }',
  gift_budget: '{ "program": "KH-TRI-AN", "amount": 10000000 }',
  contract: '{ "no": "01/2026/HĐMB", "signedOn": "2026-01-05", "note": "" }',
};
