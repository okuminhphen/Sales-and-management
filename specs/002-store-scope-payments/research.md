# Research: Thanh toán, trả hàng và giao hàng tách theo từng shop

Cách truyền `StoreScope` và chọn câu cần lọc theo [R1 và R2 của T07c](../001-store-scope-orders/research.md).

## R1. Callback không có shop

- **Decision**: `apply(callback)` giữ chữ ký. Câu đầu tiên đọc `order_id` và `store_id` của khoản theo ID đã ký. Các câu sau dùng shop đó.
- **Rationale**: Mã tham chiếu gửi VNPay là `V2<paymentId>`, duy nhất toàn hệ thống và nằm trong phần được ký. Không cần tin thêm thông tin nào.
- **Alternatives considered**: Thêm shop vào địa chỉ IPN. VNPay chỉ gọi một địa chỉ cho mỗi tài khoản, và tham số trên địa chỉ không được ký.

## R2. Kiểm trùng mã giao dịch theo shop

- **Decision**: Tìm `event_key` và `provider_transaction_id` kèm `store_id`, khớp hai unique của migration 0008.
- **Rationale**: Shop có tài khoản VNPay riêng ở T31 thì mã của hai tài khoản độc lập. Tìm rộng hơn unique sẽ cho kết quả khác nhau
  giữa lúc đọc và lúc ghi.
- **Đánh đổi**: Khi còn dùng chung tài khoản, một mã giao dịch được ký cho hai khoản ở hai shop sẽ không bị báo trùng.
  Trường hợp này cần VNPay tự ký hai kết quả khác nhau cho cùng một giao dịch, mỗi kết quả đúng số tiền của từng khoản.

## R3. Mã yêu cầu gửi hãng vận chuyển

- **Decision**: `provider_request_key` tìm trên mọi shop, không lọc.
- **Rationale**: Unique của cột này là toàn hệ thống vì hãng nhận mã mà không biết shop. Nguyên tắc III của constitution cho phép ngoại lệ này.

## R4. Trình duyệt quay về từ VNPay

- **Decision**: `orderForVnPayPayment` không nhận shop.
- **Rationale**: Chỉ chạy sau khi chữ ký hợp lệ và chỉ trả mã đơn. Trang kết quả đọc trạng thái qua API có kiểm quyền và shop.

## R5. Điều kiện không bị test phát hiện khi bỏ

- **Kết quả ngày 2026-12-22**: không còn chỗ nào. Thử 21 lần, gồm vô hiệu từng điều kiện `store_id = ?` và đổi từng giá trị shop
  thành `happyshop` trong cả câu đọc lẫn INSERT. Cả 21 lần `storeScopePayments.test.ts` đều đỏ.
- **Phạm vi**: 5 file `persistence/` đổi trong nhánh này.
- **Cách làm**: xem [quickstart](quickstart.md) mục 3.
