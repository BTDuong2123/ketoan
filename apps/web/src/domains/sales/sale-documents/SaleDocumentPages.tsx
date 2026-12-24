/**
 * Phiếu bán hàng (BH10) và hàng bán trả lại (BH11) — màn dùng chung components/goods-document, dữ liệu mẫu ở các tệp JSON
 * cùng thư mục (đến khi có API thật: lib/tradeDocs.ts, docs/api/13-manual-documents.md).
 */
import type { TradeDoc } from '@/lib/tradeDocs';
import { GoodsDocumentPage } from '@/components/goods-document/GoodsDocumentPage';
import saleSamples from './sale-samples.json';
import returnSamples from './return-samples.json';

export function SaleDocumentsPage() {
  return <GoodsDocumentPage kind="sale" code="BH10" seed={saleSamples as unknown as TradeDoc[]} subtitle="Hoá đơn / phiếu bán hàng: khách hàng, dòng hàng, thuế, thu tiền (để trống = ghi công nợ)" />;
}

export function SalesReturnPage() {
  return <GoodsDocumentPage kind="sale_return" code="BH11" seed={returnSamples as unknown as TradeDoc[]} subtitle="Khách trả lại hàng: dòng hàng trả, thuế giảm, trả tiền khách (để trống = trừ công nợ)" />;
}
