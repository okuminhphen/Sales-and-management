# Spec: Thanh toán VNPay

Cập nhật: 2026-12-24 · Trạng thái: Đã triển khai · PRD: C-12, C-13
Code: `modules/payment`, `infrastructure/payment/vnpay-gateway-v2.ts`, web `PaymentPage`, `PaymentStatusPage`

## 1. Mục tiêu

Khách thanh toán online an toàn; trạng thái đơn chỉ đổi khi VNPay xác nhận qua kênh server-to-server.

## 2. Luồng

```text
Web ──POST /create-payment-url──> API ──(ký HMAC-SHA512)──> URL VNPay (hết hạn 15 phút)
Trình duyệt ──> VNPay ──IPN GET /vnpay/ipn──> API: kiểm chữ ký, số tiền, idempotent → cập nhật payment
VNPay ──redirect GET /payment-return──> API ──> Web /payment-status (chỉ hiển thị)
Web ◀─Socket.IO joinPayment/payment status── API
```

## 3. Luật nghiệp vụ

- **BR-1** Số tiền và mã giao dịch (`vnp_TxnRef = V2<paymentId>`) do server tạo từ đơn; client
  không gửi số tiền. VND nguyên đồng, nhân 100 theo chuẩn VNPay.
- **BR-2** Chữ ký kiểm bằng so sánh constant-time; tham số sắp theo thứ tự byte của key.
- **BR-3** IPN là nguồn sự thật. Return URL chỉ để điều hướng và hiển thị.
- **BR-4** Trạng thái payment: `pending → processing → completed | failed | cancelled`. Một
  payment `completed` không bao giờ lùi trạng thái (`completed_conflict`).
- **BR-5** IPN lặp lại trả `replayed`, không tạo event thứ hai. Sai số tiền → `amount_mismatch`;
  trùng mã giao dịch VNPay cho payment khác → `provider_transaction_conflict`.
- **BR-6** Phương thức: `VNPAY`, `COD`, `CASH` (tham chiếu lịch sử). `GET /payment-capabilities`
  cho web biết phương thức nào bật.
- **BR-7** Production bắt buộc `VNP_TMN_CODE`, `VNP_HASH_SECRET`, URL thanh toán HTTPS.
- **BR-8** Khoản thanh toán thuộc shop của đơn. Mở thanh toán và đọc trạng thái chỉ áp dụng cho đơn của shop trong
  access context. IPN dùng chung một địa chỉ, shop lấy từ khoản có mã trong `vnp_TxnRef` đã ký. Trùng sự kiện và trùng
  mã giao dịch tính trong từng shop. IPN vẫn ghi nhận tiền khi shop đang tạm ngưng.
- **BR-9** VNPay đưa mọi khách về một địa chỉ. API tìm shop của khoản đã ký rồi đưa khách về trang của shop đó.
- **BR-10** Mọi shop còn dùng chung một tài khoản VNPay. Tài khoản riêng thuộc [T31](../platform/todo.md).

## 4. API

`GET /payment-methods`, `GET /payment-capabilities`, `POST /create-payment-url`,
`GET /vnpay/ipn`, `GET /payment-return`, `GET /order/:orderId/payment-status`.

## 5. Tiêu chí chấp nhận

- Given IPN có chữ ký sai, then không đổi DB và trả mã lỗi chữ ký cho VNPay.
- Given IPN thành công gửi 2 lần, then payment `completed` một lần, lần hai `replayed`.
- Given người dùng đóng tab sau khi trả tiền, then IPN vẫn hoàn tất đơn.
- Given URL quá 15 phút, then không tạo được giao dịch hợp lệ và giữ hàng được nhả.
- Given cùng mã giao dịch ở hai shop, when IPN của cả hai tới, then mỗi shop ghi nhận đúng khoản của mình.
- Given chủ shop A, when hỏi trạng thái thanh toán đơn của shop B, then nhận kết quả như đơn không tồn tại.
