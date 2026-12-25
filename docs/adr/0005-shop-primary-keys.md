# ADR-0005 — Khóa chính của dữ liệu shop bắt đầu bằng `store_id`

## Trạng thái

Accepted — 2026-12-25. Bổ sung cho [ADR-0003](0003-multi-store-platform.md) và [ADR-0004](0004-postgresql.md).

## Bối cảnh

Từ revision 5, mỗi bản ghi bán hàng thuộc một shop và mọi khóa ngoại giữa hai bảng cùng shop là `(store_id, x_id) → (store_id, id)`. Khóa chính vẫn chỉ có `id`.
Khi một máy chủ không còn đủ, cách tách dữ liệu tự nhiên là theo shop: chia bảng thành phần (partition) hoặc dùng Citus. Cả hai đều đòi cột chia nằm trong khóa chính.
T12 sắp thêm bảng mới. Đổi khóa trước T12 thì bảng mới dùng luôn dạng cuối.

## Quyết định

1. Bảng thuộc shop có khóa chính `(store_id, id)`. Bảng nối không có `id` riêng dùng `(store_id, <các cột nối>)`. Migration [0012](../../apps/api/src/database/v2/migrations/0012-shop-primary-keys.ts) áp dụng cho 44 bảng.
2. `account_roles` giữ khóa `id`. Vai trò toàn nền tảng không thuộc shop nào, mà khóa chính không nhận giá trị trống.
3. 42 bảng có `id` giữ thêm unique `uq_<bảng>_id` cho tới khi T12b xong. Lúc quyết định còn khoảng 244 câu SQL tìm bản ghi chỉ bằng `id`. Bỏ khóa này ngay thì tìm một đơn trong 500.000 đơn chậm từ 0,02 ms lên 22 ms.
4. Mã khoản thanh toán, mã yêu cầu gửi hãng vận chuyển và mã sự kiện vẫn duy nhất trên mọi shop, vì callback đến mà không nêu shop.
5. Model Sequelize của bảng thuộc shop dùng `shopKey()`. Lưu hoặc xóa một bản ghi đã đọc luôn kèm shop trong điều kiện.

**Cập nhật 2026-12-25, T12b.** Mọi câu SQL đã nêu shop và CI kiểm điều này, nên migration [0014](../../apps/api/src/database/v2/migrations/0014-shop-in-every-query.ts) bỏ 42 unique ở mục 3.
Số `id` vẫn không trùng giữa các shop vì mỗi bảng dùng một bộ đếm chung, nhưng database không còn tự chặn một số chèn tay. [Số đo](../../specs/017-shop-in-every-query/research.md).

## Phương án đã cân nhắc

| Phương án | Lợi ích | Lý do chưa chọn |
| --- | --- | --- |
| Giữ khóa `id` | Không phải làm gì | Bảng của T12 theo dạng cũ, sau này phải đổi nhiều bảng hơn |
| Thêm khóa mới, giữ mọi khóa cũ | Không phải tạo lại khóa ngoại | Thêm một index cho mỗi bảng, mọi lệnh ghi chậm đi mà không câu đọc nào nhanh hơn |
| Đổi khóa và bỏ luôn unique của `id` | Đúng dạng cuối | Các câu chỉ nêu `id` phải đọc cả index. Phải sửa 244 câu trước |
| Dùng UUID thay số tăng | Sinh mã không cần database | Đổi mọi ID đã lưu và mọi hợp đồng HTTP, không giải quyết việc chia theo shop |

## Hệ quả

- Tốc độ đọc và ghi trên một máy chủ không đổi. Đây là bước chuẩn bị, không phải tối ưu. [Số đo](../../specs/015-shop-primary-keys/research.md).
- Muốn chia bảng hoặc dùng Citus còn phải xử lý các mã duy nhất toàn hệ thống ở mục 4.
- Bảng mới thuộc shop không cần `uq_<bảng>_id`, vì câu truy vấn mới luôn nêu shop. Test báo lỗi nếu khóa chính của bảng mới không mở đầu bằng `store_id`.
- Trong model, `id` đứng trước `storeId`. Sequelize nối bảng bằng cột khóa đầu tiên.
