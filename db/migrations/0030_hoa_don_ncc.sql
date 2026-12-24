-- =============================================================================
-- 0030 Hoá đơn đầu vào của nhà cung cấp + bảng nhận diện mã hàng NCC
--   - supplier_invoices: mỗi hoá đơn NCC một dòng (đầu hoá đơn: mẫu số, ký hiệu, số, ngày, MST, tổng tiền) — nguồn gõ tay,
--     Excel, AI đọc ảnh / PDF hay API. Phiếu nhập gắn với hoá đơn qua NCC + số (+ ký hiệu) hoá đơn — không cột liên kết cứng.
--     Hoá đơn là chứng từ: chỉ huỷ (ghi người, lúc, lý do), không xoá.
--   - supplier_invoice_lines: dòng hàng theo cách NCC ghi (mã / tên / ĐVT bên NCC) + mã, ĐVT bên mình đã nhận diện.
--   - supplier_item_aliases: "dữ liệu học" — NCC × (mã | tên) × ĐVT bên NCC → mã + ĐVT bên mình. Người dùng chọn mã cho dòng
--     chưa nhận diện thì ghi vào đây; lần sau hoá đơn ghi y như vậy tự nhận đúng mã. NCC đổi tên hàng = thêm một cách ghi mới.
--   - Tệp đính kèm của hoá đơn (ảnh, PDF, XML gốc) dùng chung purchase_attachments (owner_type 'invoice').
-- =============================================================================

CREATE TABLE IF NOT EXISTS supplier_invoices (
  id               bigserial PRIMARY KEY,
  tenant_id        bigint NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  partner_code     text   NOT NULL,
  invoice_form     text   NOT NULL DEFAULT '',        -- ký hiệu mẫu số (1, 01GTKT…)
  invoice_series   text   NOT NULL DEFAULT '',        -- ký hiệu hoá đơn (C26MHZ…)
  invoice_no       text   NOT NULL,
  invoice_date     date,
  seller_tax_code  text   NOT NULL DEFAULT '',
  seller_name      text   NOT NULL DEFAULT '',
  buyer_tax_code   text   NOT NULL DEFAULT '',
  total_before_tax numeric(18,2) NOT NULL DEFAULT 0,
  total_discount   numeric(18,2) NOT NULL DEFAULT 0,
  total_tax        numeric(18,2) NOT NULL DEFAULT 0,
  total            numeric(18,2) NOT NULL DEFAULT 0,
  source           text   NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'excel', 'ai', 'api')),
  status           text   NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cancelled')),
  data             jsonb  NOT NULL DEFAULT '{}'::jsonb, -- thông tin thêm: hình thức thanh toán, mã tra cứu, độ tin cậy AI, tệp gốc…
  note             text   NOT NULL DEFAULT '',
  created_by       text   NOT NULL DEFAULT '',
  updated_by       text   NOT NULL DEFAULT '',
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  cancelled_by     text,
  cancelled_at     timestamptz,
  cancel_reason    text
);
-- Một hoá đơn còn hiệu lực cho mỗi NCC × ký hiệu × số (nhập lại / quét lại không sinh bản trùng).
CREATE UNIQUE INDEX IF NOT EXISTS supplier_invoices_uniq ON supplier_invoices (tenant_id, partner_code, lower(invoice_series), ltrim(invoice_no, '0')) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS supplier_invoices_partner_idx ON supplier_invoices (tenant_id, partner_code, invoice_date);
CREATE INDEX IF NOT EXISTS supplier_invoices_no_idx ON supplier_invoices (tenant_id, ltrim(invoice_no, '0'));
COMMENT ON TABLE supplier_invoices IS 'Hoá đơn đầu vào của NCC (đầu hoá đơn) — nguồn gõ tay / Excel / AI / API; đối soát với phiếu nhập qua NCC + số hoá đơn. Chỉ huỷ, không xoá.';

CREATE TABLE IF NOT EXISTS supplier_invoice_lines (
  id              bigserial PRIMARY KEY,
  tenant_id       bigint NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  invoice_id      bigint NOT NULL REFERENCES supplier_invoices(id) ON DELETE CASCADE,
  line_no         integer NOT NULL,
  ncc_sku         text   NOT NULL DEFAULT '',      -- mã hàng bên NCC
  ncc_name        text   NOT NULL DEFAULT '',      -- tên hàng bên NCC
  ncc_unit        text   NOT NULL DEFAULT '',      -- ĐVT bên NCC
  qty             numeric(18,4) NOT NULL DEFAULT 0,
  price           numeric(18,4) NOT NULL DEFAULT 0, -- đơn giá CHƯA thuế theo ĐVT của NCC
  discount_amount numeric(18,2) NOT NULL DEFAULT 0,
  amount          numeric(18,2) NOT NULL DEFAULT 0, -- thành tiền chưa thuế
  tax_rate        numeric(5,2),                     -- NULL = không chịu thuế
  tax_amount      numeric(18,2) NOT NULL DEFAULT 0,
  is_gift         boolean NOT NULL DEFAULT false,
  sku             text,                             -- mã bên mình (NULL = chưa nhận diện)
  unit            text,                             -- ĐVT bên mình
  match_source    text   NOT NULL DEFAULT 'none' CHECK (match_source IN ('alias', 'declared', 'own_sku', 'manual', 'none')),
  data            jsonb  NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS supplier_invoice_lines_inv_idx ON supplier_invoice_lines (invoice_id, line_no);
CREATE INDEX IF NOT EXISTS supplier_invoice_lines_sku_idx ON supplier_invoice_lines (tenant_id, sku);
COMMENT ON TABLE supplier_invoice_lines IS 'Dòng hàng hoá đơn NCC theo cách NCC ghi (mã / tên / ĐVT bên NCC) + mã, ĐVT bên mình đã nhận diện.';

CREATE TABLE IF NOT EXISTS supplier_item_aliases (
  id            bigserial PRIMARY KEY,
  tenant_id     bigint NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  partner_code  text   NOT NULL,
  ncc_sku       text   NOT NULL DEFAULT '',
  ncc_name      text   NOT NULL DEFAULT '',
  ncc_name_key  text   NOT NULL DEFAULT '',   -- tên bỏ dấu, chữ thường (để tra)
  ncc_unit      text   NOT NULL DEFAULT '',
  sku           text   NOT NULL,
  unit          text   NOT NULL,
  hits          integer NOT NULL DEFAULT 1,  -- số lần gặp lại (độ tin cậy)
  source        text   NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'auto', 'ai')),
  last_seen_at  timestamptz NOT NULL DEFAULT now(),
  created_by    text   NOT NULL DEFAULT '',
  updated_by    text   NOT NULL DEFAULT '',
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS supplier_item_aliases_uniq ON supplier_item_aliases (tenant_id, partner_code, lower(ncc_sku), ncc_name_key, lower(ncc_unit));
CREATE INDEX IF NOT EXISTS supplier_item_aliases_sku_idx ON supplier_item_aliases (tenant_id, sku);
COMMENT ON TABLE supplier_item_aliases IS 'Nhận diện mã hàng NCC (dữ liệu học): NCC × mã / tên / ĐVT bên NCC → mã + ĐVT bên mình; học khi người dùng chọn mã cho dòng hoá đơn.';

-- Tệp đính kèm cho hoá đơn NCC (ảnh, PDF, XML gốc).
ALTER TABLE purchase_attachments DROP CONSTRAINT IF EXISTS purchase_attachments_owner_type_check;
ALTER TABLE purchase_attachments ADD CONSTRAINT purchase_attachments_owner_type_check CHECK (owner_type IN ('partner', 'document', 'policy', 'invoice'));
