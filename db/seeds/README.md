# Dữ liệu gốc

Danh mục và cấu hình định khoản chuẩn của công ty. Phần mềm đọc thẳng từ đây:

- **Quay về dữ liệu gốc** (màn TI08 ở menu Tiện ích, nút ở đầu các màn danh mục): chép đè từng bộ từ tệp vào danh mục của đơn vị.
- **Định khoản** mặt hàng chưa có trong danh mục mặt hàng: lấy bộ tài khoản, loại thuế từ `product-accounts.jsonl`.
- **Khởi tạo đơn vị** (`src/db/seed.ts`): hệ thống tài khoản từ `accounts.csv`.

| Tệp | Danh mục | Ghi chú |
|---|---|---|
| `accounts.csv` | Hệ thống tài khoản (ACC1) | Tên, tên tiếng Anh, tính chất số dư, cờ theo dõi chi tiết và cờ tính chất (ngoại tệ, thuế GTGT, công nợ nội bộ, luôn tăng, sổ cái…) |
| `default-accounts.jsonl` | Tài khoản ngầm định (ACC41) | mười một ô của form + tài khoản của bộ định khoản |
| `tax-codes.jsonl` | Loại thuế (ACC43) | |
| `cost-items.jsonl` | Khoản mục (ACC24) | cây cha – con |
| `departments.jsonl` | Bộ phận (ACC26) | cửa hàng: BH + mã cửa hàng |
| `branches.jsonl` | Chi nhánh (DM02) | chỉ thêm / cập nhật |
| `warehouses.jsonl` | Kho theo chi nhánh (DM12) | mã kho, chi nhánh sở hữu, kho mặc định (nhận dòng nhập xuất không ghi mã kho); chỉ thêm / cập nhật |
| `posting-reasons.jsonl` | Lý do – tài khoản (ACC18) | |
| `item-classes.jsonl` | Nhóm hạch toán mặt hàng (ACC17) | bộ tài khoản; mặt hàng gán nhóm ở `product-accounts.jsonl` |
| `product-categories.jsonl` | Phân loại hàng hoá (DM11) | group = cây nhóm hàng; industry = cấp 1; brand = cấp 2 |
| `product-accounts.jsonl` | Mặt hàng (DM10, ACC17) | chỉ thêm / cập nhật; gồm ghi chú, thuế TTĐB; bộ định khoản đọc thẳng khi mặt hàng chưa có trong phần mềm |
| `partner-groups.jsonl` | Nhóm đối tượng (DM08) | |
| `partners.jsonl` | Đối tượng (DM03) | không gồm khách lẻ; chỉ thêm / cập nhật |
| `bank-accounts.jsonl` | Tài khoản ngân hàng (DM09) | |
| `payment-methods.jsonl` | Hình thức thanh toán (DM05) | |
| `employees.jsonl` | Nhân viên (DM04) | |
| `contracts.jsonl` | Hợp đồng (ACC25) | |
| `asset-categories.jsonl` | Loại tài sản (ACC37) | loại cha "TSCĐ hữu hình" |
| `tool-groups.jsonl` | Nhóm công cụ dụng cụ (ACC19) | |
| `capital-sources.jsonl`, `usage-purposes.jsonl`, `cases.jsonl`, `projects.jsonl` | ACC20, ACC21, DM06, DM07 | trống |

Thứ tự quay về toàn bộ khai ở `DATASETS` (`src/modules/default-data/default-data.service.ts`).

Định dạng JSONL: mỗi dòng một đối tượng JSON. Dòng đầu của mỗi tệp là mô tả (`_table`, `_description`, `_columns`), không phải bản ghi.

Tên, địa chỉ, mã số thuế, điện thoại, số tài khoản trong các tệp là dữ liệu giả để chạy thử. Sửa bản gốc thì sửa thẳng tệp (giữ đúng tên trường), chạy test `test/default-data.test.ts`, rồi cập nhật phần mềm.
