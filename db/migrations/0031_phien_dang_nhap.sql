-- 0031 Phiên đăng nhập thu hồi được: mỗi người dùng một số phiên bản phiên (session_version), ghi kèm vào vé đăng nhập.
--      Đổi mật khẩu, quản trị đặt lại mật khẩu / khoá / đổi vai trò, "Đăng xuất các thiết bị khác" → tăng số này → mọi vé cũ
--      bị từ chối (các máy khác tự đăng xuất). Mặc định 1: vé cấp trước khi có cột (không ghi số) vẫn dùng được tới khi hết hạn.
ALTER TABLE users ADD COLUMN IF NOT EXISTS session_version integer NOT NULL DEFAULT 1;
COMMENT ON COLUMN users.session_version IS 'Số phiên bản phiên đăng nhập: vé có số khác số này bị từ chối. Tăng khi đổi / đặt lại mật khẩu, khoá, đổi vai trò, đăng xuất các thiết bị khác.';
