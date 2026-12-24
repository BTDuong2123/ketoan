# Database mẫu đầy đủ TSCĐ và CCDC

Database PostgreSQL: **`ketoan_mau_daydu_20261015`**. Đơn vị **`demo`**, tên **Công ty Mẫu - TSCĐ CCDC đầy đủ**. Kỳ xem: **01/10/2026–31/10/2026**, chọn Tất cả chi nhánh.

Ứng dụng tại http://localhost:8088 đã chuyển sang database này qua `.env`. Database `ketoan` cũ vẫn được giữ nguyên. Đây là dữ liệu giả định để học quy trình; hóa đơn có tiền tố MAU và VAT 10% được giả định, không dùng kê khai thật.

## Nội dung bộ mẫu

- Hai chi nhánh CN01, CN02; bộ phận IT, kinh doanh; nhà cung cấp, khách mua thanh lý và chủ sở hữu giả định.
- Số dư đầu 30/09/2026 có tiền mặt, ngân hàng, TSCĐ, hao mòn, CCDC đang phân bổ, CCDC còn trong kho và vốn chủ sở hữu. Hai bên số dư cân bằng.
- 12 thẻ: 5 TSCĐ, 7 CCDC; có tài sản mới, chuyển sổ, đã trích hết nhưng vẫn sử dụng, nâng cấp, thanh lý, báo hỏng, tạm ngừng, phân bổ một lần, điều chuyển và phân bổ chi phí cho hai bộ phận.
- Bốn hóa đơn mẫu: ba mua vào, một bán thanh lý. Có phiếu ngân hàng, phiếu tiền mặt và đối trừ thanh toán đúng hóa đơn.
- Khấu hao/phân bổ tháng 10 đã ghi sổ trên cả hai bộ sổ. Có bút toán ghi giảm tài sản và xử lý phần CCDC hỏng chưa phân bổ.

## Theo dõi từng nghiệp vụ

| Tình huống | Phiếu và dữ liệu cần xem |
|---|---|
| Mua máy chủ 60 triệu | MAU-MUA-TS01: Nợ 2411/Có 33111, VAT 6 triệu vào 1332; lịch sử MAU-TS01 có phiếu nghiệm thu Nợ 2114/Có 2411; MAU-TT-TS01 trả đủ 66 triệu |
| Mua laptop 18 triệu | MAU-MUA-CC01: nhập 1531 và VAT 1,8 triệu; lịch sử MAU-CC01 có phiếu xuất dùng Nợ 24228/Có 1531; MAU-TT-CC01 trả 10 triệu, còn nợ 9,8 triệu |
| Nâng cấp máy chủ 20 triệu | MAU-NC-TS04: tập hợp 2414 và VAT 2 triệu; MAU-NT-TS04: Nợ 2114/Có 2414; MAU-TT-TS04 trả đủ 22 triệu; thẻ MAU-TS04 tăng nguyên giá 60→80 triệu, giữ lũy kế 12 triệu, trích phần còn 68 triệu/48 tháng |
| Sửa chữa thông thường | MAU-SUACHUA: chi phí 2 triệu vào 64278, trả qua ngân hàng; không tăng nguyên giá |
| Máy chủ thanh lý 16/10 | MAU-TS05 trích tới 15/10; phiếu ghi giảm ở lịch sử thẻ xóa nguyên giá 60 triệu, hao mòn 48.483.871 đồng và đưa 11.516.129 đồng còn lại vào 8111 |
| Thu tiền thanh lý | MAU-BAN-TS05: thu ngân hàng 16,5 triệu gồm giá bán 15 triệu và VAT 1,5 triệu; MAU-CP-TS05 chi tháo dỡ 500.000 đồng |
| Laptop hỏng 09/10 | MAU-CC04 phân bổ tới 08/10; lịch sử thẻ có phiếu Nợ 64231/Có 24228: 11.806.452 đồng, theo giả định được duyệt ghi chi phí và không bồi thường |
| Máy in tạm ngừng | MAU-CC05 còn 2,5 triệu, tháng 10 không trích; đây là ví dụ kiểm thử trạng thái, không phải quy tắc tự động ngừng phân bổ khi không dùng |
| Phân bổ một lần | MAU-CC06 chuột 150.000 đồng: mua vào 24218, trích hết trong tháng, vẫn quản lý hiện vật |
| Điều chuyển | MAU-CC02 bàn ghế chuyển CN01→CN02 ngày 15/10, giữ tổng giá trị; chi phí tháng chia theo ngày sử dụng |
| Chia chi phí | MAU-CC07 bộ thiết bị 24 triệu, trích 1 triệu/tháng: 60% IT tại CN01 và 40% kinh doanh tại CN02 |
| Hết khấu hao/phân bổ vẫn dùng | MAU-TS03 và MAU-CC03: trích thêm bằng 0, vẫn có trong danh sách |

Các phiếu ghi tăng/giảm lập từ thẻ được cấp số PK tự động; mở **Lịch sử** của thẻ để xem phiếu liên kết. Tìm các phiếu còn lại bằng mã MAU ở **Phiếu kế toán**, **Phiếu báo nợ**, **Phiếu báo có**, **Phiếu chi** hoặc danh sách chứng từ.

## Các màn hình xem thử

- BC TSCĐ và CCDC → BC theo dõi TSCĐ và CCDC (ACC85).
- BC TSCĐ và CCDC → Sổ tài sản (ACC29), Báo cáo tài sản (ACC42).
- Nghiệp vụ TSCĐ và CCDC → TSCĐ, khấu hao/phân bổ, đánh giá lại, điều chuyển, kiểm kê.
- Nghiệp vụ kế toán → Công cụ dụng cụ; các loại phiếu.
- Bảng cân đối số phát sinh, sổ chi tiết 2114, 2141, 2414, 24228, 33111 và bảng kê hóa đơn mua/bán.

## Đối chiếu tháng 10/2026

Đã kiểm tra **35 điều kiện** trên cả hai bộ sổ: mọi bút toán cân, tổng phát sinh Nợ=Có, số dư Nợ=Có, sổ tài sản đang giữ khớp nguyên giá/hao mòn/chờ phân bổ trên sổ cái, công nợ và hóa đơn khớp.

| Chỉ tiêu | Giá trị (đồng) |
|---|---:|
| Khấu hao và phân bổ tháng 10 | 5.397.312 |
| Nguyên giá TSCĐ còn giữ, TK 2114 | 230.000.000 |
| Hao mòn TSCĐ còn giữ, TK 2141 | 79.287.635 |
| CCDC còn chờ phân bổ, TK 24228 | 37.467.742 |
| Nâng cấp dở dang TK 2414 | 0 |
| CCDC chưa xuất dùng trong kho, TK 1531 | 5.000.000 |
| Nhà cung cấp còn phải trả | 9.800.000 |
| VAT đầu vào TSCĐ, TK 1332 | 8.000.000 |
| VAT đầu vào CCDC, TK 1331 | 1.800.000 |
| VAT đầu ra thanh lý, TK 33311 | 1.500.000 |
| Tiền ngân hàng cuối kỳ | 416.500.000 |
| Tiền mặt cuối kỳ | 19.350.000 |

**Lưu ý cách đọc báo cáo thẻ:** báo cáo ACC85 vẫn trình bày nguyên giá và giá trị còn lại lịch sử của các thẻ đã ghi giảm trong tháng. Bút toán xóa các giá trị đó nằm ở phiếu ghi giảm. Khi đối chiếu số tài sản còn giữ cuối kỳ với sổ cái, loại các thẻ `disposed`; không lấy tổng lịch sử của cả thẻ đã thanh lý làm số dư tài sản còn giữ. Đối chiếu đã thực hiện ở phạm vi toàn đơn vị; báo cáo phân bổ chi phí theo chi nhánh và bộ phận không đồng nghĩa báo cáo cân đối riêng từng chi nhánh.

Kết quả máy kiểm tra ở `.local/ketoan_mau_daydu_20261015-verification.json`. Script tạo và kiểm chứng: `scripts/seed-full-assets-demo.mjs`. Script có checkpoint, chạy lại tiếp tục bước còn thiếu, không tạo trùng các bước đã hoàn thành. Chỉ chạy với database mẫu được chỉ định.

## Chạy và đổi database

Mở Docker Desktop rồi chạy `start-ketoan.cmd`. Đăng nhập bằng đơn vị `demo`, tài khoản quản trị và mật khẩu trong `.env`.

Để quay lại database cũ:

```powershell
.\stop-ketoan.cmd
Copy-Item .local\env-before-full-demo.env .env
.\start-ketoan.cmd
```

Để chuyển lại bộ mẫu đầy đủ:

```powershell
.\stop-ketoan.cmd
Copy-Item .env.mau-daydu .env
.\start-ketoan.cmd
```

Không chia sẻ các tệp `.env*`, không chạy `docker compose down -v` nếu muốn giữ các database.
