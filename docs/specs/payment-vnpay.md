# Spec: Thanh toán VNPay

Cập nhật: 2026-12-26 · Trạng thái: Đã triển khai · PRD: C-12, C-13
Code: `modules/payment`, `infrastructure/payment/`, worker `payment:reconcile`, web `PaymentPage`, `PaymentStatusPage`, `PaymentSettings`, `OrderMoney`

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
- **BR-7** URL thanh toán và API truy vấn của VNPay phải là HTTPS ở production. `VNP_TMN_CODE` và `VNP_HASH_SECRET` là tài khoản của HappyShop, đặt cả hai hoặc không đặt.
- **BR-8** Khoản thanh toán thuộc shop của đơn. Mở thanh toán và đọc trạng thái chỉ áp dụng cho đơn của shop trong
  access context. IPN dùng chung một địa chỉ, shop lấy từ khoản có mã trong `vnp_TxnRef` đã ký. Trùng sự kiện và trùng
  mã giao dịch tính trong từng shop. IPN vẫn ghi nhận tiền khi shop đang tạm ngưng.
- **BR-9** VNPay đưa mọi khách về một địa chỉ. API tìm shop của khoản đã ký rồi đưa khách về trang của shop đó.
- **BR-10** Mỗi shop nhận tiền bằng tài khoản VNPay riêng. Shop chưa kết nối thì không có lựa chọn VNPay. Chỉ
  HappyShop được dùng tài khoản trong biến môi trường khi chưa có tài khoản riêng.
- **BR-11** Khoản nào ký bằng tài khoản nào thì chỉ được kiểm bằng tài khoản đó, kể cả khi shop đã đổi hoặc ngừng.
- **BR-12** Tài khoản chỉ được bật sau khi VNPay xác nhận. API hỏi về một giao dịch không tồn tại: `91` là đúng,
  `02` hoặc `97` là sai, còn lại là chưa biết và không lưu gì.
- **BR-13** Chuỗi bí mật được mã hóa, gắn với shop và mã kết nối, không bao giờ trả ra ([ADR-0007](../adr/0007-shop-payment-secrets.md)).
- **BR-14** Chủ shop hoàn tiền thủ công: tạo khoản hoàn, tự chuyển tiền, rồi nhập mã giao dịch. Mỗi khoản hoàn bằng cả khoản thu,
  mỗi khoản thu có nhiều nhất một khoản hoàn đang chờ hoặc đã hoàn. Mã giao dịch không dùng lại trong shop.
  Khoản hoàn đang chờ chặn mọi bước của đơn. Hoàn xong thì đơn hủy, hàng và voucher quay lại trong cùng một transaction.
- **BR-15** Khoản VNPay chưa có kết quả được worker hỏi lại từ phút thứ 17, thưa dần tới mỗi ngày một lần. Không có giao dịch (`91`)
  hoặc thất bại (`02`) là thất bại. Chưa hoàn tất (`01`) được chờ tới phút 45. Câu trả lời sai chữ ký, sai khoản, sai số tiền
  hoặc trạng thái khác không đổi gì. Kết quả ghi qua cùng đường với IPN nên IPN tới sau không ghi thêm.
- **BR-16** Tiền tới sau khi đơn đã hủy vẫn được ghi nhận. Đơn không mở lại, chủ shop hoàn khoản đó.

## 4. API

`GET /payment-methods`, `GET /payment-capabilities`, `POST /create-payment-url`,
`GET /vnpay/ipn`, `GET /payment-return`, `GET /order/:orderId/payment-status`.

Chủ shop: `GET`, `PUT`, `DELETE /payment-config/vnpay` ([hợp đồng](../../specs/029-shop-vnpay/plan.md)),
`POST /payments/:paymentId/refunds`, `POST /refunds/:refundId/{complete,cancel}`. Người của chi nhánh: `GET /orders/:orderId/payments`
([hợp đồng](../../specs/030-refund-reconcile/plan.md#hợp-đồng)).

## 5. Tiêu chí chấp nhận

- Given IPN có chữ ký sai, then không đổi DB và trả mã lỗi chữ ký cho VNPay.
- Given IPN thành công gửi 2 lần, then payment `completed` một lần, lần hai `replayed`.
- Given người dùng đóng tab sau khi trả tiền, then IPN vẫn hoàn tất đơn.
- Given URL quá 15 phút, then không tạo được giao dịch hợp lệ và giữ hàng được nhả.
- Given cùng mã giao dịch ở hai shop, when IPN của cả hai tới, then mỗi shop ghi nhận đúng khoản của mình.
- Given khoản của shop A, when IPN ký bằng tài khoản của shop B hoặc của nền tảng, then trả `97` và sổ không đổi.
- Given shop đổi tài khoản khi khách đang trả, when IPN tới, then khoản được ghi nhận bằng tài khoản cũ.
- Given khách đóng trang VNPay, when VNPay trả lời không có giao dịch, then đơn quá hạn tự hủy và hàng quay lại.
- Given hai người cùng bấm hoàn, then có một khoản hoàn và hàng quay lại một lần.
- Given chủ shop A, when hỏi trạng thái thanh toán đơn của shop B, then nhận kết quả như đơn không tồn tại.
