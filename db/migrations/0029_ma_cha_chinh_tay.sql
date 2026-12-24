-- 0029 Mã hàng cha: đánh dấu đã CHỈNH TAY (gán cha khác theo mã, hoặc cố ý bỏ cha) — công cụ "Quét cha – con theo mã" không gán
--      lại các mã này. Mặc định false (mã do quét / gợi ý theo mã).
ALTER TABLE products ADD COLUMN IF NOT EXISTS parent_manual boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN products.parent_manual IS 'true = mã cha do người dùng chỉnh tay (kể cả bỏ cha) — quét cha – con theo mã bỏ qua.';
