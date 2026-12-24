# Chạy trên Windows

Cần Node.js >= 22.12 và Docker Desktop. Đặt mã nguồn ở đường dẫn ngắn (ví dụ `C:\du-an\ketoan`): đường dẫn quá dài làm `npm install` lỗi.

## Cách 1: toàn bộ bằng Docker

Chép `.env.example` thành `.env`, sửa `JWT_SECRET` và mật khẩu, rồi chạy:

```powershell
docker compose up -d --build
```

## Cách 2: PostgreSQL trong Docker, API và giao diện bằng Node.js

Thêm `DATABASE_URL=postgres://ketoan:<DB_PASSWORD>@127.0.0.1:5434/ketoan` vào `.env`, rồi nhấp đúp `start-ketoan.cmd`. Tắt bằng `stop-ketoan.cmd`.

Giao diện: http://localhost:8088, đơn vị `demo`, email `admin@ketoan.local`, mật khẩu lấy từ `SEED_ADMIN_PASSWORD` trong `.env`. Đổi mật khẩu sau khi đăng nhập.

Không chạy `docker compose down -v` nếu cần giữ dữ liệu.
