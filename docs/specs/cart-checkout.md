# Spec: Giỏ hàng và checkout

Cập nhật: 2026-12-17 · Trạng thái: Đã triển khai (nhận tại cửa hàng) · PRD: C-08…C-10, A-05
Code: `modules/commerce` (cart, `order-checkout-v2`, `voucher-*`), web `Cart`, `PaymentPage`, `guestCartMerge.ts`

## 1. Mục tiêu

Khách gom hàng, áp voucher và đặt đơn mà không bao giờ bán vượt tồn kho hoặc tạo đơn trùng.

## 2. Luật nghiệp vụ

- **BR-1** Khách vãng lai lưu giỏ trong `localStorage`; khi đăng nhập, giỏ local được gộp vào
  giỏ server rồi xóa local.
- **BR-2** Giỏ server theo customer, mỗi dòng là một biến thể + số lượng; cần `cart.manage.own`.
- **BR-3** Checkout hiện hỗ trợ **online + nhận tại cửa hàng** (`fulfillmentType=store_pickup`).
  Body: `checkoutKey`, `branchId`, `recipientName`, `recipientPhone`, `voucherCode | null`,
  `items[]` (1–100 dòng). Không nhận giá, trạng thái thanh toán hay customerId từ client.
- **BR-4** `checkoutKey` là idempotency key: gửi lại cùng key + cùng nội dung trả về đơn cũ;
  cùng key khác nội dung trả `idempotency_conflict`.
- **BR-5** Trong một transaction: khóa sản phẩm/biến thể → tính giá từ DB → áp voucher
  (`percent` có trần `max_discount_amount`, hoặc `fixed`) → phân bổ giảm giá theo dòng →
  tạo order + items → claim voucher → **giữ hàng** tại chi nhánh 15 phút → xóa dòng khỏi giỏ.
- **BR-6** Thiếu hàng ở bất kỳ dòng nào thì cả đơn bị từ chối (`insufficient_stock`).
- **BR-7** Giữ hàng quá hạn mà chưa thanh toán/xác nhận được worker `inventory-reservation:expire`
  nhả lại kho.
- **BR-8** Voucher: trạng thái `draft/active/inactive/expired`; redemption `reserved → redeemed | released`.
  Admin hiện chỉ xem voucher.

## 3. API

`GET /cart/read/:userId`, `POST /cart/add`, `PUT /cart/update`, `DELETE /cart/delete/:cartProductSizeId`,
`GET /voucher/read`, `POST /order/create`.

## 4. Tiêu chí chấp nhận

- Given tồn kho 1 và hai khách cùng checkout 1 sản phẩm, then đúng một đơn thành công.
- Given gửi lại `POST /order/create` cùng `checkoutKey` do mạng chập chờn, then không tạo đơn thứ hai.
- Given voucher `percent` 50% trần 100.000đ trên đơn 1.000.000đ, then giảm 100.000đ.
- Given 15 phút trôi qua chưa thanh toán, then số lượng giữ được trả lại kho.

## 5. Câu hỏi mở

- Mở checkout `delivery` (GHN + COD) — xem [orders-fulfillment](orders-fulfillment.md).
- Màn hình tạo/sửa voucher cho quản trị.
- Bỏ `:userId` khỏi `GET /cart/read/:userId` (dùng access context).
