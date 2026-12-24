/**
 * Danh mục hàng chuẩn (22/10/2026): mặt hàng + đơn vị tính / tỉ lệ quy đổi + bảng giá công ty / chi nhánh khai ở phần
 * mềm kế toán; hệ thống bán hàng kéo về qua luồng thay đổi (feed*) để hiển thị và bán.
 *
 *   getProduct / saveProduct   trọn một mặt hàng: thông tin, cờ trạng thái, đơn vị tính, giá ở mọi bảng giá
 *   listPriceLists / savePriceList / deletePriceList / setPriceListBranches
 *   feedMeta / feedProducts / feedPrices    luồng thay đổi cho hệ thống bán hàng (con trỏ updated_at + id)
 *   importCatalog              nạp dữ liệu ban đầu từ hệ thống bán hàng (chạy một lần lúc chuyển sang khai ở đây)
 *
 * Luật dữ liệu:
 *   - Mỗi mặt hàng có đúng MỘT đơn vị tỉ lệ 1 (đơn vị nhỏ nhất) và tối đa một đơn vị bán chính.
 *   - Đổi đơn vị tính / giá của mặt hàng thì chạm products.updated_at → luồng mặt hàng mang theo trọn bộ đơn vị tính.
 *   - Xoá (mặt hàng, dòng giá, bảng giá) ghi catalog_tombstones để hệ thống bán hàng xoá theo.
 */

export { type UnitInput, type PriceInput, type ProductInput } from './catalog-types.js';
export { productDto, checkUnits, suggestParent, scanParents, getProduct, saveProduct, deleteProduct, skuExists } from './product.service.js';
export { listPriceRows, savePriceRows, listPriceLists, savePriceList, deletePriceList, setPriceListBranches } from './price.service.js';
export { parseCursor, feedMeta, feedProducts, feedPrices, type Cursor } from './catalog-feed.js';
export { importCatalog, type ImportInput } from './catalog-bulk.js';
