/**
 * Phiếu chuyển kho (KHO01): chi nhánh / kho xuất → nhận, dòng hàng + số lượng (không tiền). Màn dùng chung
 * components/goods-document, dữ liệu mẫu ở transfer-samples.json (đến khi có API thật: docs/api/13-manual-documents.md).
 */
import type { TradeDoc } from '@/lib/tradeDocs';
import { GoodsDocumentPage } from '@/components/goods-document/GoodsDocumentPage';
import mau from './transfer-samples.json';

export function StockTransferPage() {
  return <GoodsDocumentPage kind="transfer" code="KHO01" seed={mau as unknown as TradeDoc[]} subtitle="Chuyển hàng giữa chi nhánh / kho: chọn nơi xuất, nơi nhận, mã hàng và số lượng" />;
}
