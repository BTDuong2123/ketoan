-- 24/12/2026 — Đổi tên cột, khoá JSON và mã nội bộ còn tiếng Việt sang tiếng Anh (chữ hiện trên màn hình không đổi).
-- Chỉ đổi TÊN, không đổi số liệu. Dữ liệu cũ đọc được ngay sau khi chạy.

-- 1. Cột "bên NCC" → supplier_*
ALTER TABLE supplier_products RENAME COLUMN ncc_sku TO supplier_sku;
ALTER TABLE supplier_products RENAME COLUMN ncc_name TO supplier_name;
ALTER TABLE supplier_invoice_lines RENAME COLUMN ncc_sku TO supplier_sku;
ALTER TABLE supplier_invoice_lines RENAME COLUMN ncc_name TO supplier_name;
ALTER TABLE supplier_invoice_lines RENAME COLUMN ncc_unit TO supplier_unit;
ALTER TABLE supplier_item_aliases RENAME COLUMN ncc_sku TO supplier_sku;
ALTER TABLE supplier_item_aliases RENAME COLUMN ncc_name TO supplier_name;
ALTER TABLE supplier_item_aliases RENAME COLUMN ncc_name_key TO supplier_name_key;
ALTER TABLE supplier_item_aliases RENAME COLUMN ncc_unit TO supplier_unit;

-- 2. Khoá và mã trong các cột JSON (đi sâu mọi cấp)
CREATE FUNCTION pg_temp.english_json(v jsonb, parent text DEFAULT '') RETURNS jsonb LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  keys CONSTANT jsonb := '{"nccSku":"supplierSku","nccName":"supplierName","nccUnit":"supplierUnit","nccNote":"supplierNote","nccCount":"supplierCount","cktt":"paymentDiscount","ckttAmount":"paymentDiscountAmount","ckttExpected":"paymentDiscountExpected","ton":"onHand","tonKho":"warehouseStock","tonShop":"shopStock","banShop":"shopSales","banShopNgay":"shopSalesByDay","banThangTruoc":"prevMonthSales","dangDat":"onOrder","diDuong":"inTransit","diDuongKho":"warehouseInTransit","diDuongShop":"shopInTransit","maxKho":"maxWarehouse","minKho":"minWarehouse","khoTon":"warehouseOnHand"}';
  vals CONSTANT jsonb := '{"maxKho":"maxWarehouse","minKho":"minWarehouse","tonKho":"warehouseStock","diDuongKho":"warehouseInTransit","diDuongShop":"shopInTransit","tonShop":"shopStock","banShop":"shopSales","banThangTruoc":"prevMonthSales","dangDat":"onOrder","ncc_program":"supplier_program","ncc_extra":"supplier_extra","cktt_invalid":"payment_discount_invalid","van_chuyen":"freight","boc_xep":"handling","luu_kho":"storage","bao_hiem":"insurance","kiem_dinh":"inspection","lan_nhap":"last_receipt","bang_gia":"price_list"}';
  s text;
BEGIN
  CASE jsonb_typeof(v)
    WHEN 'object' THEN
      RETURN COALESCE((SELECT jsonb_object_agg(COALESCE(keys ->> e.key, e.key), pg_temp.english_json(e.value, e.key)) FROM jsonb_each(v) e), '{}'::jsonb);
    WHEN 'array' THEN
      RETURN COALESCE((SELECT jsonb_agg(pg_temp.english_json(a.value, parent) ORDER BY a.ordinality) FROM jsonb_array_elements(v) WITH ORDINALITY a), '[]'::jsonb);
    WHEN 'string' THEN
      -- Chỉ đổi ở các trường chứa mã nội bộ; ghi chú, tên hàng… giữ nguyên.
      IF parent NOT IN ('key', 'source', 'costType', 'code', 'partnerSource') THEN RETURN v; END IF;
      s := v #>> '{}';
      IF parent = 'costType' AND s = 'khac' THEN RETURN '"other"'::jsonb; END IF;
      RETURN COALESCE(vals -> s, v);
    ELSE RETURN v;
  END CASE;
END $$;

UPDATE purchase_documents SET data = pg_temp.english_json(data) WHERE data <> pg_temp.english_json(data);
UPDATE purchase_policies SET scope = pg_temp.english_json(scope), rule = pg_temp.english_json(rule)
 WHERE scope <> pg_temp.english_json(scope) OR rule <> pg_temp.english_json(rule);
UPDATE stock_max_requests SET data = pg_temp.english_json(data) WHERE data <> pg_temp.english_json(data);
UPDATE transfer_requests SET data = pg_temp.english_json(data) WHERE data <> pg_temp.english_json(data);
UPDATE order_formulas SET config = pg_temp.english_json(config) WHERE config <> pg_temp.english_json(config);
UPDATE supplier_invoices SET data = pg_temp.english_json(data) WHERE data <> pg_temp.english_json(data);
UPDATE supplier_invoice_lines SET data = pg_temp.english_json(data) WHERE data <> pg_temp.english_json(data);

-- 3. Lý do hạch toán thuộc phân hệ mua hàng
UPDATE posting_reasons SET flags = jsonb_set(flags, '{module}', '"purchasing"') WHERE flags ->> 'module' = 'mua-hang';

-- 4. Loại tệp đính kèm
ALTER TABLE purchase_attachments ALTER COLUMN kind SET DEFAULT 'other';
UPDATE purchase_attachments t SET kind = m.new_kind
  FROM (VALUES ('khac', 'other'), ('hop_dong', 'contract'), ('hoa_don', 'invoice'), ('hoa_don_xml', 'invoice_xml'), ('bien_ban', 'minutes'), ('bao_gia', 'quotation'), ('chung_tu_10', 'document_10'), ('chung_tu_11', 'document_11')) AS m(old_kind, new_kind) WHERE t.kind = m.old_kind;

-- 5. Mã mẫu in trong cấu hình mẫu in (mã màn + ':' + mã mẫu)
UPDATE print_template_settings t SET template_code = split_part(t.template_code, ':', 1) || ':' || m.new_id
  FROM (VALUES ('s07-doc', 's07-portrait'), ('s38-doc', 's38-portrait'), ('ctll', 'contract-profit-detail'), ('kiemtra', 'document-checks'), ('thcp', 'expense-summary'), ('thll', 'contract-profit'), ('ctkm', 'cost-item-detail'), ('kmcn', 'cost-item-branch'), ('thdt', 'dimension-summary'), ('tuoino', 'debt-aging'), ('tuoino-nhom', 'debt-aging-group'), ('cnmh', 'debt-by-item'), ('cnnv', 'debt-by-employee'), ('htt', 'debt-by-term'), ('cnnb', 'internal-debt'), ('congno', 'debt-ledger'), ('thcn', 'debt-summary'), ('thcn-cn', 'debt-summary-branch'), ('bkct', 'document-listing'), ('bkct-du', 'document-listing-full'), ('sodutien', 'cash-balances'), ('thcl', 'document-summary'), ('thgtgt', 'vat-summary'), ('pbcp', 'expense-allocation'), ('gv', 'costing'), ('nxt', 'stock-movement'), ('kq', 'store-results'), ('laigop', 'gross-profit'), ('mh', 'by-product'), ('nk', 'journal'), ('th', 'summary'), ('ct', 'detail'), ('httt', 'payment-methods'), ('kh', 'by-customer'), ('kho', 'by-branch'), ('phieu', 'by-document'), ('daihan', 'long-term'), ('giamthue', 'tax-reduction'), ('chi', 'payment'), ('chi-chung', 'general-payment'), ('doi', 'exchange'), ('tra', 'supplier-return'), ('tra-80', 'supplier-return-80'), ('phan-bo', 'cost-allocation'), ('pxk-qua', 'gift-issue'), ('pxk', 'issue-note'), ('pnk', 'receipt-note'), ('pnk-a5', 'receipt-note-a5'), ('pnk-sl', 'receipt-note-qty'), ('vcnb', 'internal-delivery'), ('bb-ck', 'discount-minutes'), ('bbgt', 'handover-minutes'), ('bang', 'table'), ('ke', 'shelf'), ('unc', 'payment-order'), ('tem3', 'label3'), ('tem4', 'label4'), ('tem5', 'label5'), ('tem6', 'label6'), ('tem7', 'label7'), ('tem8', 'label8')) AS m(old_id, new_id)
 WHERE split_part(t.template_code, ':', 2) = m.old_id;
