# Spec: Giỏ hàng và checkout

Cập nhật: 2026-12-25 · Trạng thái: Đã triển khai (nhận tại cửa hàng) · PRD: C-08…C-10, A-05
Code: `modules/commerce` (cart, `order-checkout-v2`, `voucher-*`), web `Cart`, `PaymentPage`, `guestCartMerge.ts`

## 1. Mục tiêu

Khách gom hàng, áp voucher và đặt đơn mà không bao giờ bán vượt tồn kho hoặc tạo đơn trùng.

## 2. Luật nghiệp vụ

- **BR-1** Khách vãng lai lưu giỏ trong `localStorage`; khi đăng nhập, giỏ local được gộp vào
  giỏ server rồi xóa local.
  Gộp bị ngắt giữa chừng thì lần sau gộp nốt, không cộng hai lần. Món đã ngừng bán ở lại trên thiết bị và không chặn món khác.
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
  nhả lại kho. Một worker phục vụ mọi shop. Một lượt lỗi không chặn các lượt sau.
- **BR-8** Voucher: trạng thái `draft/active/inactive/expired`; redemption `reserved → redeemed | released`.
  Admin hiện chỉ xem voucher.
- **BR-9** Giỏ, voucher, đơn và giữ hàng thuộc một shop. `checkoutKey` và mã voucher chỉ duy nhất trong shop.
  Biến thể, chi nhánh hoặc voucher của shop khác bị xử lý như không tồn tại.

- **BR-10** Khách thêm hàng bằng mã SKU. Giỏ và đơn trả từng lựa chọn kèm tên, rỗng với hàng một phiên bản
  ([hợp đồng](../../specs/019-shop-by-sku/contracts/shop-api.md)).

- **BR-11** Đổi giỏ là đặt số lượng muốn có kèm số lượng khách đang thấy. Gửi lại không đổi kết quả. Giỏ đã đổi ở nơi khác thì trả 409 `CART_CHANGED`,
  web tải lại giỏ và báo khách kiểm tra ([kế hoạch 026](../../specs/026-shop-cart/plan.md)).
- **BR-12** Shop đã đóng không nhận giỏ và đơn. Khách cũ vẫn đăng nhập và xem đơn của mình ở địa chỉ của shop.

## 3. API

`GET /cart/read/:userId`, `PUT /cart/items/:variantId`, `DELETE /cart/delete/:cartItemId`,
`GET /voucher/read`, `POST /order/create`.

## 4. Tiêu chí chấp nhận

- Given tồn kho 1 và hai khách cùng checkout 1 sản phẩm, then đúng một đơn thành công.
- Given gửi lại `POST /order/create` cùng `checkoutKey` do mạng chập chờn, then không tạo đơn thứ hai.
- Given voucher `percent` 50% trần 100.000đ trên đơn 1.000.000đ, then giảm 100.000đ.
- Given hai shop có cùng mã voucher và cùng `checkoutKey`, when đặt đơn ở cả hai, then mỗi shop có một đơn và chỉ trừ lượt voucher của mình.
- Given mất câu trả lời khi thêm hàng, when khách bấm lại, then giỏ có đúng số lượng đã chọn.
- Given hai tab cùng đổi một dòng, then tab gửi sau dựa trên giỏ cũ bị từ chối và thấy số lượng mới.
- Given 15 phút trôi qua chưa thanh toán, then số lượng giữ được trả lại kho.

## 5. Câu hỏi mở

- Mở checkout `delivery` (GHN + COD) — xem [orders-fulfillment](orders-fulfillment.md).
- Màn hình tạo/sửa voucher cho quản trị.
- Bỏ `:userId` khỏi `GET /cart/read/:userId` (dùng access context).
