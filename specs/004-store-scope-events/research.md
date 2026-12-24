# Research: Sự kiện và worker biết rõ shop

## R1. Shop nằm ở phần bao của sự kiện

- **Decision**: Thêm `storeId` (chuỗi) và `schemaVersion: 1` cạnh `eventId`, lấy từ cột `outbox_events.store_id`.
- **Rationale**: Mọi loại sự kiện có cùng một chỗ để đọc shop. Cột này có khóa ngoại tới `stores` và luôn có giá trị.
- **Alternatives considered**: Thêm vào `payload` của từng loại. Dễ sót khi thêm loại mới, và sự kiện đã lưu sẽ không có.

## R2. Chỉ phát loại sự kiện đã có nơi nhận

- **Bằng chứng ngày 2026-12-24**: Dùng RabbitMQ 4.3 thật với đúng hàng đợi `ai.catalog-indexer`. `catalog.product.upserted` được nhận.
  `commerce.order.created` bị trả về với lỗi `unroutable`, vì chưa có hàng đợi nào gắn với `commerce.*`.
- **Decision**: Bỏ ba loại `commerce.order.*` khỏi danh sách phát. Đơn hàng vẫn ghi sự kiện trong transaction như cũ.
- **Rationale**: Sự kiện nằm lại với 0 lần thử, nên khi có nơi nhận chỉ cần thêm loại vào danh sách là phát được cả phần cũ.
- **Alternatives considered**: Tạo sẵn hàng đợi cho đơn hàng: phình mãi vì không ai đọc. Bỏ cờ `mandatory`: mất sự kiện mà không báo.
- **Cần nhớ khi thêm nơi nhận**: sự kiện đơn đã thử đủ 20 lần trước thay đổi này không tự phát lại. Hiện chỉ có dữ liệu local.

## R3. Dọn ảnh kiểm mọi shop

- **Decision**: Giữ câu kiểm ảnh còn dùng trên mọi shop, không lọc theo shop của yêu cầu.
- **Rationale**: Xóa ảnh không hoàn tác được. Lọc theo shop chỉ làm việc xóa dễ sai hơn. Kết quả không trả ra cho shop nào nên không lộ dữ liệu.

## R4. Redis không giữ dữ liệu của shop

- **Kiểm ngày 2026-12-24**: các khóa đang dùng là `rate-limit:*` theo IP hoặc email, và `otp:*` theo email. Socket.IO dùng Redis để chuyển
  tin giữa các bản API, tên phòng xử lý ở T08c.
- **Decision**: Không đổi. Tài khoản là chung cho nền tảng, giới hạn theo shop sẽ cho phép lách bằng cách đổi shop.
- **Khi thêm cache cho shop**: khóa phải bắt đầu bằng `store:{id}:` theo [kiến trúc](../../docs/platform/architecture.md).

## R5. Kết quả kiểm chứng

- **Worker thật với RabbitMQ 4.3, ngày 2026-12-24**: ghi xen kẽ hai sự kiện sản phẩm và hai sự kiện đơn của shop thứ hai. Hai sự kiện sản phẩm
  tới hàng đợi với `storeId` của shop đó. Hai sự kiện đơn còn `attempts = 0`.
- **Cố tình làm sai**: đổi shop của sự kiện thành `happyshop`, bỏ câu kiểm ảnh còn dùng, chỉ đóng yêu cầu dọn của `happyshop`. Cả ba lần
  `storeScopeEvents.test.ts` đều đỏ.
