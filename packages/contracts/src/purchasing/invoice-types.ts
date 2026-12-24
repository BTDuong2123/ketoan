/** Kiểu dữ liệu hoá đơn nhà cung cấp. */

export type InvoiceSource = 'manual' | 'excel' | 'ai' | 'api';
export type InvoiceStatus = 'active' | 'cancelled';

/** alias = bảng nhận diện đã học · declared = khai mặt hàng NCC · own_sku = NCC ghi đúng mã mình · manual = người dùng chọn · none = chưa nhận diện. */
export type MatchSource = 'alias' | 'declared' | 'own_sku' | 'manual' | 'none';

export interface InvoiceLine {
  id?: string;
  lineNo: number;
  /** Mã / tên / ĐVT theo cách NCC ghi trên hoá đơn. */
  supplierSku: string;
  supplierName: string;
  supplierUnit: string;
  qty: number;
  /** Đơn giá CHƯA thuế theo ĐVT của NCC. */
  price: number;
  discountAmount: number;
  /** Thành tiền chưa thuế (= SL × đơn giá − chiết khấu). */
  amount: number;
  /** Thuế suất %; null = không chịu thuế (KCT). */
  taxRate: number | null;
  taxAmount: number;
  /** Hàng khuyến mại / tặng kèm (giá 0). */
  isGift: boolean;
  /** Mã hàng + ĐVT bên mình (đã nhận diện / người dùng chọn). Trống = chưa nhận diện. */
  sku: string | null;
  unit: string | null;
  matchSource: MatchSource;
  /** Gợi ý khi chưa nhận diện chắc (điểm 0–1, cao trước). */
  candidates?: MatchCandidate[];
}

export interface SupplierInvoice {
  id?: string;
  partnerCode: string;
  /** Ký hiệu mẫu số (1, 01GTKT…), ký hiệu hoá đơn (C26MHZ…), số hoá đơn. */
  form: string;
  series: string;
  no: string;
  date: string;
  sellerTaxCode: string;
  sellerName: string;
  buyerTaxCode: string;
  /** Tổng theo hoá đơn (NCC ghi). */
  totalBeforeTax: number;
  totalDiscount: number;
  totalTax: number;
  total: number;
  source: InvoiceSource;
  status: InvoiceStatus;
  note: string;
  /** Thông tin thêm (hình thức thanh toán, mã tra cứu, độ tin cậy AI, tên tệp gốc…). */
  data: Record<string, unknown>;
  lines: InvoiceLine[];
  createdBy?: string; updatedBy?: string; createdAt?: string; updatedAt?: string;
  cancelledBy?: string | null; cancelledAt?: string | null; cancelReason?: string | null;
}

/** Một cách ghi đã học: NCC × (mã | tên) × ĐVT bên NCC → mã + ĐVT bên mình. */
export interface ItemAlias {
  id?: string;
  partnerCode: string;
  supplierSku: string;
  supplierName: string;
  supplierUnit: string;
  sku: string;
  unit: string;
  hits: number;
  source: 'manual' | 'auto' | 'ai';
  lastSeenAt?: string;
  createdBy?: string; updatedBy?: string; createdAt?: string; updatedAt?: string;
}

export interface MatchCandidate { sku: string; name: string; unit?: string; score: number; why: string }

/* ------------------------------------------------------------------ từ dữ liệu đọc được → hoá đơn */

export const r2 = (x: number) => Math.round(x * 100) / 100;

/** Mã thuế đầu vào theo thuế suất trên hoá đơn: 8 → V08; null (không chịu thuế) → V13K. */
export const taxCodeOfRate = (rate: number | null) => (rate === null ? 'V13K' : `V${String(Math.round(rate)).padStart(2, '0')}`);
