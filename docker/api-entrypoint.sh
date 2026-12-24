#!/bin/sh
# Khởi động API trong container. Migration + seed do job db-migrate (dist/db/setup.js) chạy trước; API chỉ kiểm phiên bản DB.
set -e
# Chạy bằng người dùng thường (node), không phải root: lỡ bị chiếm tiến trình cũng không ghi được mã nguồn trong container.
mkdir -p "$DATA_DIR" && chown -R node:node "$DATA_DIR"
exec su node -s /bin/sh -c 'exec node dist/main.js'
