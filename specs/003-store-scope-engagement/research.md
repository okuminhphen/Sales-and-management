# Research: Đánh giá, yêu thích, hội thoại và thông báo tách theo từng shop

Cách truyền `StoreScope` và chọn câu cần lọc theo [R1 và R2 của T07c](../001-store-scope-orders/research.md).

## R1. Hồ sơ khách và sản phẩm phải cùng shop

- **Decision**: Câu kiểm sản phẩm của lượt xem và yêu thích lọc `products.store_id` và nối khách bằng `c.store_id = p.store_id`.
- **Rationale**: Kiểm cả hai trong một câu. Không cần thêm truy vấn hay tham số.

## R2. Thông báo lọc theo shop ngoài tài khoản

- **Decision**: Cả ba câu dùng `recipient_account_id` và `store_id`.
- **Rationale**: Bảng này không gắn với hồ sơ khách, nên lọc theo tài khoản là chưa đủ khi một tài khoản có mặt ở nhiều shop.
  [store-access](../../docs/platform/specs/store-access.md) quy định khách chỉ xem thông báo của mình trong shop.
- **Alternatives considered**: Một hộp thông báo chung cho mọi shop. Trái với quy định trên.

## R3. Đánh giá công khai

- **Decision**: Service nhận `scope` ở đầu. Route lấy shop bằng `createLegacyStoreScope` như danh mục công khai, tra lỗi thì trả 503.
- **Rationale**: Giữ địa chỉ cũ cho tới khi có đường dẫn theo shop ở T09.

## R4. Kiểm quyền vào phòng Socket.IO

- **Decision**: Để lại T08.
- **Rationale**: Hai câu kiểm trong `socket-v2.ts` so `customer_id` lấy từ access context. Hồ sơ khách chỉ thuộc một shop nên không vào được
  phòng của shop khác. T08 xử lý việc chọn shop cho kết nối và tên phòng.

## R5. Điều kiện không bị test phát hiện khi bỏ

- **Kết quả ngày 2026-12-23**: không còn chỗ nào. Thử 42 lần, gồm vô hiệu từng điều kiện `store_id = ?`, từng phép nối
  `c.store_id = p.store_id` và đổi từng giá trị shop thành `happyshop`. Cả 42 lần `storeScopeEngagement.test.ts` đều đỏ.
- **Phạm vi**: 9 file `persistence/` đổi trong nhánh này.
- **Cách làm**: xem [quickstart](quickstart.md) mục 3.
