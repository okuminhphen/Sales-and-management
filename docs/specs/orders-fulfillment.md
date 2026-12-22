# Spec: Đơn hàng và giao nhận

Cập nhật: 2026-12-22 · Trạng thái: Một phần · PRD: C-11, C-14, C-15, C-22, A-06, A-07
Code: `modules/commerce` (order-query/confirmation/cancellation, delivery-shipment), `modules/address`

## 1. Trạng thái

| Trường | Giá trị |
| --- | --- |
| `status` | `pending → confirmed → completed`, hoặc `cancelled` |
| `fulfillment_status` | `unfulfilled → preparing → ready_for_pickup / shipping → fulfilled`, `exception`, `cancelled` |
| `fulfillment_type` | `store_pickup` (đang mở), `delivery` (chưa mở checkout), `carry_out` (lịch sử POS) |
| Shipment | `pending → booked → shipping → delivered`, `failed`, `returning → returned`, `cancelled` |
| Return | `requested → approved → received → inspected → completed`, `rejected`, `cancelled` (chưa có API) |

Mọi chuyển trạng thái ghi `order_status_history` (from/to + actor).

## 2. Luật nghiệp vụ

- **BR-1** Khách xem đơn của mình (`order.read.own`); nhân viên xem theo chi nhánh
  (`order.read.branch`) hoặc toàn shop (`order.read.global`). Phân trang tối đa 100.
- **BR-2** Xác nhận đơn: chỉ đơn `pending`; cần `order.manage.branch` đúng chi nhánh hoặc
  `order.manage.global`. Điều kiện: tổng payment `completed` ≥ tổng tiền đơn, không còn payment
  `pending/processing`, không có refund đang mở (nếu không: `payment_not_settled`). Reservation
  đã quá hạn vẫn xác nhận được nếu đơn đã trả đủ (worker không cho hết hạn khi còn payment
  đang chờ); đơn chưa trả đủ mà hết hạn thì `reservation_expired`. Trong cùng transaction: chuyển đơn sang
  `confirmed`, voucher `reserved → redeemed`, xác nhận reservation.
- **BR-3** Hủy đơn (nhân viên): lý do bắt buộc ≤ 500 ký tự; chỉ khi `pending`, `unfulfilled`,
  `store_pickup` và không có thanh toán thành công; nhả voucher và reservation trong cùng
  transaction. Khách **chưa** tự hủy được.
- **BR-4** Giao hàng: service tạo shipment GHN cho đơn `delivery` `pending` (COD hợp lệ) đã có
  nhưng chưa có route/checkout gọi tới. Chỉ tạo được cho đơn của shop. Mã yêu cầu gửi hãng duy nhất trên mọi shop.
- **BR-5** Địa chỉ: `GET /address/provinces|districts|wards` proxy master-data GHN, cache 12 giờ,
  timeout `GHN_TIMEOUT_MS`, rate limit 60 lần/phút/IP. Lỗi provider trả 502.
- **BR-6** Đọc, xác nhận và hủy chỉ áp dụng cho đơn của shop trong access context. Đơn của shop khác trả như không
  tồn tại, kể cả với quyền `*.global`.
- **BR-7** Bán tại quầy (POS) đã gỡ. `POST /order/in-store` trả 404. Đơn `carry_out` cũ vẫn đọc được.

## 3. API

`GET /order/read`, `/order/read/:userId`, `/order/branch/:branchId`, `/order/:orderId`,
`POST /order/:orderId/confirm`, `POST /order/:orderId/cancel`, `GET /address/*`.

## 4. Tiêu chí chấp nhận

- Given nhân viên chi nhánh A, when xác nhận đơn của chi nhánh B, then 403.
- Given chủ shop A, when mở hoặc hủy đơn của shop B, then nhận kết quả như đơn không tồn tại và đơn B không đổi.
- Given đơn đã thanh toán VNPay, when nhân viên hủy, then 409 (`payment_unresolved`).
- Given GHN timeout, when gọi `/address/provinces`, then 502 và log `application.dependency_failed`.

## 5. Việc còn lại

0. **Chưa có bước giao hàng/hoàn tất đơn.** Không route nào chuyển đơn sang
   `ready_for_pickup`/`fulfilled`/`completed`; `consumeOrderReservation` (trừ kho) chưa được gọi.
   Xem [business-review](../quality/business-review-2026-12-17.md#b1).
1. Mở checkout `delivery`: chọn địa chỉ → phí GHN → COD/VNPay → tạo shipment sau xác nhận.
2. Cho khách hủy đơn `pending` chưa thanh toán.
3. API trả hàng/hoàn tiền theo schema `returns` và quyền `return.manage.branch`, `refund.approve.global`.
