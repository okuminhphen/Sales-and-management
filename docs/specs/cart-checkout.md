# Spec: Giỏ hàng và checkout

Cập nhật: 2026-12-25 · Trạng thái: Đã triển khai (nhận tại cửa hàng) · PRD: C-08…C-10, A-05
Code: `modules/commerce` (cart, `checkout`, `voucher-*`), web `Cart`, `PaymentPage`, `guestCartMerge.ts`

## 1. Mục tiêu

Khách gom hàng, áp voucher và đặt đơn mà không bao giờ bán vượt tồn kho hoặc tạo đơn trùng.

## 2. Luật nghiệp vụ

- **BR-1** Khách vãng lai lưu giỏ trong `localStorage`; khi đăng nhập, giỏ local được gộp vào
  giỏ server rồi xóa local.
  Gộp bị ngắt giữa chừng thì lần sau gộp nốt, không cộng hai lần. Món đã ngừng bán ở lại trên thiết bị và không chặn món khác.
- **BR-2** Giỏ server theo customer, mỗi dòng là một biến thể + số lượng; cần `cart.manage.own`.
- **BR-3** Khách nhận hàng tại một điểm nhận của shop. Trang đặt hàng xin **báo giá** trước: giá từng SKU, giảm giá, tổng tiền,
  các cách trả tiền và điểm nhận nào đủ hàng. Báo giá không giữ hàng. Khi đã chọn điểm nhận, báo giá kèm `quoteToken` có hạn 15 phút,
  gắn với shop, khách, món, voucher, điểm nhận và tổng tiền ([kế hoạch 027](../../specs/027-quote-checkout/plan.md)).
- **BR-4** Đặt hàng gửi `checkoutKey`, `quoteToken`, `branchId`, người nhận, `paymentMode`, `voucherCode` và `items[]` (1–100 dòng).
  Server không nhận giá hay mã khách từ trình duyệt. Gửi lại cùng `checkoutKey` và cùng nội dung thì trả đơn cũ, kể cả khi báo giá đã hết hạn.
  Khác nội dung trả 409 `CHECKOUT_KEY_REUSED`.
- **BR-5** Trong một transaction: khóa khách, tính lại giá và voucher, so với báo giá, tạo đơn, giữ voucher, giữ hàng, xóa món khỏi giỏ.
  Giá đã đổi thì trả 409 `PRICE_CHANGED`, khách xem tổng mới rồi tự bấm lại.
- **BR-6** Thiếu hàng ở bất kỳ dòng nào thì cả đơn bị từ chối với `OUT_OF_STOCK` và nêu đúng món thiếu.
- **BR-7** Cách trả tiền chốt lúc đặt: `cash_pickup` giữ hàng 2 giờ để shop xác nhận, `vnpay` giữ 15 phút để thanh toán, `none` cho đơn 0đ.
  Mỗi khách có tối đa ba đơn chờ xác nhận chưa thanh toán ở một shop. Quá hạn thì worker `inventory-reservation:expire` hủy đơn, trả hàng và voucher.
  Một lượt lỗi không chặn các lượt sau.
- **BR-8** Voucher: trạng thái `draft/active/inactive/expired`; redemption `reserved → redeemed | released`.
  [Quản lý mã giảm giá](../../specs/040-shop-vouchers/spec.md) cho phép tạo, sửa, tạm dừng và bật lại theo shop. Khách nhập mã không phân biệt hoa thường.
  Báo giá gắn với phiên bản mã. Khi đặt bằng báo giá cũ, 409 `PRICE_CHANGED` yêu cầu báo giá lại, còn `VOUCHER_NOT_ELIGIBLE` yêu cầu kiểm tra lại mã. Đơn đã đặt giữ mức giảm ban đầu.
- **BR-9** Giỏ, voucher, đơn và giữ hàng thuộc một shop. `checkoutKey` và mã voucher chỉ duy nhất trong shop.
  Biến thể, chi nhánh hoặc voucher của shop khác bị xử lý như không tồn tại.

- **BR-10** Khách thêm hàng bằng mã SKU. Giỏ và đơn trả từng lựa chọn kèm tên, rỗng với hàng một phiên bản
  ([hợp đồng](../../specs/019-shop-by-sku/contracts/shop-api.md)).

- **BR-11** Đổi giỏ là đặt số lượng muốn có kèm số lượng khách đang thấy. Gửi lại không đổi kết quả. Giỏ đã đổi ở nơi khác thì trả 409 `CART_CHANGED`,
  web tải lại giỏ và báo khách kiểm tra ([kế hoạch 026](../../specs/026-shop-cart/plan.md)).
- **BR-12** Shop đã đóng không nhận giỏ và đơn. Khách cũ vẫn đăng nhập và xem đơn của mình ở địa chỉ của shop.

## 3. API

`GET /cart/read/:userId`, `PUT /cart/items/:variantId`, `DELETE /cart/delete/:cartItemId`,
`POST /checkout/quotes`, `POST /orders`.

## 4. Tiêu chí chấp nhận

- Given tồn kho 1 và hai khách cùng checkout 1 sản phẩm, then đúng một đơn thành công.
- Given gửi lại `POST /orders` cùng `checkoutKey` do mạng chập chờn, then không tạo đơn thứ hai.
- Given giá đổi sau khi khách xem tổng tiền, when khách đặt, then không có đơn và khách thấy tổng mới.
- Given voucher `percent` 50% trần 100.000đ trên đơn 1.000.000đ, then giảm 100.000đ.
- Given hai shop có cùng mã voucher và cùng `checkoutKey`, when đặt đơn ở cả hai, then mỗi shop có một đơn và chỉ trừ lượt voucher của mình.
- Given mất câu trả lời khi thêm hàng, when khách bấm lại, then giỏ có đúng số lượng đã chọn.
- Given hai tab cùng đổi một dòng, then tab gửi sau dựa trên giỏ cũ bị từ chối và thấy số lượng mới.
- Given hết hạn giữ hàng mà chưa thanh toán hoặc xác nhận, then số lượng giữ được trả lại kho.

## 5. Câu hỏi mở

- Mở checkout `delivery` (GHN + COD) — xem [orders-fulfillment](orders-fulfillment.md).
- Màn hình tạo/sửa voucher cho quản trị.
- Bỏ `:userId` khỏi `GET /cart/read/:userId` (dùng access context).
