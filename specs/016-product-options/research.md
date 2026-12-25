# Research: Sản phẩm có lựa chọn theo ngành

## 1. Lựa chọn nằm trong bảng, không nằm trong JSON

- **Quyết định**: ba bảng `product_options`, `product_option_values`, `variant_values`. Khóa ngoại nhiều cột chứa shop, sản phẩm và lựa chọn.
- **Lý do**: database tự từ chối SKU chọn hai cỡ, hoặc chọn giá trị của sản phẩm khác. Lọc theo giá trị dùng index.
- **Đã cân nhắc**: một cột JSON trên SKU. Gọn hơn nhưng mọi quy tắc trên phải tự kiểm ở mã nguồn.

## 2. Thông tin mô tả nằm trong JSON

- **Quyết định**: `products.attributes` là JSONB, kiểm bằng hồ sơ loại hàng khi lưu.
- **Lý do**: 18 loại hàng có trường khác nhau và không trường nào tạo ra SKU. Thêm loại hàng không cần migration.

## 3. Lưu cả sản phẩm một lần

- **Quyết định**: `PUT` nhận toàn bộ sản phẩm kèm phiên bản đã đọc. Máy chủ so tổ hợp để giữ, thêm, ngừng bán hoặc xóa SKU.
- **Lý do**: form có thông tin, lựa chọn và SKU phụ thuộc nhau. Sửa từng phần dễ để lại trạng thái dở dang. SKU nhận ra bằng tổ hợp nên đổi mã hoặc giá không làm mất tồn.
- **Đã cân nhắc**: `PATCH` như thiết kế ban đầu. Phải định nghĩa cách vá mảng SKU và vẫn cần kiểm lại toàn bộ.

## 4. SKU đã dùng thì ngừng bán, chưa dùng thì xóa

- Đã dùng nghĩa là có tồn, biến động kho, giỏ, đơn, yêu cầu hoặc phiếu chuyển hàng trỏ tới.
- Khi có SKU đã dùng, bộ lựa chọn bị khóa. Muốn thêm màu cho sản phẩm chỉ có cỡ thì tạo sản phẩm mới.

## 5. Bỏ `size_name_snapshot` sớm hơn kế hoạch

- **Quyết định**: dòng đơn chỉ giữ `options_snapshot`. Cỡ cũ được chuyển sang trong cùng migration.
- **Lý do**: hai cột cùng nghĩa sẽ lệch nhau. Chưa có server chạy thật nên không cần giai đoạn ghi song song mà [database.md](../../docs/platform/database.md) dự tính.
- `product_variants.size_id` còn lại vì web hiện tại thêm vào giỏ theo cỡ. T13 đổi web rồi bỏ cột này cùng bảng `sizes`.

## 6. `product_kind` để trống được

- Form cũ không hỏi loại hàng. Đoán loại cho sản phẩm cũ dễ sai, nên để trống tới khi chủ shop lưu lại. API mới bắt buộc có.

## 7. Còn hàng tính tại một điểm nhận

- Khách nhận cả đơn ở một nơi, nên cộng tồn của nhiều nơi sẽ báo còn khi không nơi nào đủ. Chỉ tính chi nhánh bật nhận hàng và trừ hàng đang giữ.
- Chi nhánh mới loại `central` mặc định không nhận khách. Chi nhánh đã có giữ nguyên hành vi: tất cả đều nhận.

## 8. Tốc độ danh sách công khai

Đo trên máy phát triển, trung vị bảy lần, database 99.960 sản phẩm và 199.920 SKU.

| Truy vấn | Shop 40 sản phẩm | Shop 20.000 sản phẩm |
| --- | --- | --- |
| Mới nhất | 3,8 ms | 62 ms |
| Giá tăng dần | 4,3 ms | 55 ms |
| Cỡ M | 6,4 ms | 247 ms |
| Cỡ M, còn hàng | 7,0 ms | 421 ms |
| Danh sách quản trị | 3,1 ms | 17 ms |

Shop thử có vài chục tới vài trăm sản phẩm nên chưa cần bảng tổng hợp. Khi có shop trên 10.000 sản phẩm, đo lại và cân nhắc.
