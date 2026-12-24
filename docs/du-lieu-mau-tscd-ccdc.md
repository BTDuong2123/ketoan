# Dữ liệu mẫu báo cáo TSCĐ và CCDC

Tài liệu này mô tả bộ mẫu ban đầu trong database `ketoan`. Ứng dụng hiện đã chuyển sang database `ketoan_mau_daydu_20261015`, có phiếu và sổ cái đầy đủ; xem [bộ mẫu đầy đủ](du-lieu-mau-day-du.md).

Đơn vị: `demo`. Chi nhánh: `CN01`. Kỳ minh họa: **01/10/2026–31/10/2026**.

Mở `http://localhost:8088/bao-cao/theo-doi-tscd-ccdc`, chọn kỳ trên, nhóm Tất cả và bộ sổ Nội bộ hoặc Thuế. Các thẻ có mã `MAU-` và tên bắt đầu bằng `[Mẫu]`.

| Mã | Tình huống | Trích tháng 10 (đồng) |
|---|---|---:|
| MAU-TS01 | Máy chủ 60 triệu, bắt đầu sử dụng 05/10, khấu hao 60 tháng | 870.968 |
| MAU-TS02 | Máy photocopy 30 triệu, khấu hao đều 500.000/tháng | 500.000 |
| MAU-TS03 | Máy chủ khấu hao hết, vẫn sử dụng | 0 |
| MAU-TS04 | Máy chủ nâng cấp từ 60 lên 80 triệu, còn 48 tháng | 1.416.667 |
| MAU-TS05 | Máy chủ thanh lý 16/10, trích tới 15/10 | 483.871 |
| MAU-CC01 | Laptop 18 triệu, xuất dùng 10/10, phân bổ 24 tháng | 532.258 |
| MAU-CC02 | Bộ bàn ghế 6 triệu, phân bổ 250.000/tháng | 250.000 |
| MAU-CC03 | Laptop phân bổ hết, vẫn sử dụng | 0 |
| MAU-CC04 | Laptop hỏng, ghi giảm 09/10, trích tới 08/10 | 193.548 |
| MAU-CC05 | Máy in tạm ngừng phân bổ | 0 |
| **Tổng** | | **4.247.312** |

Đây là dữ liệu giả định để xem báo cáo và thử chức năng, tham khảo các ví dụ máy chủ, laptop, bàn ghế trong cuộc trò chuyện người dùng cung cấp. Thời gian và số tiền không phải khuyến nghị về chính sách kế toán hoặc thuế.

Số luỹ kế đầu là số chuyển sổ tới 30/09/2026. Phần khấu hao/phân bổ tháng 10 đã được tính và ghi sổ bằng API của ứng dụng cho cả hai bộ sổ. Thẻ đã ghi giảm và sự kiện nâng cấp phục vụ minh họa quản lý tài sản; các phiếu mua tài sản, số dư sổ cái đầu kỳ, ghi tăng nâng cấp, bán thanh lý và xử lý giá trị còn lại chưa được tạo. Vì vậy dữ liệu này không dùng để đối chiếu một bộ báo cáo tài chính hoàn chỉnh.

Bản sao lưu cơ sở dữ liệu trước khi thêm mẫu: `.local/before-assets-demo.dump`.

Script thực hiện: `scripts/seed-assets-demo.mjs`. Script chỉ chạy với đơn vị `demo`, dừng nếu đơn vị có tài sản ngoài bộ mẫu; chạy lại không tạo thêm thẻ hoặc ghi lại tháng đã trích. Không đưa vào luồng khởi động thường xuyên.

```powershell
node --env-file=.env scripts/seed-assets-demo.mjs
```
