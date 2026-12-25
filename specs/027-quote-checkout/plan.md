# Implementation Plan: Báo giá và đặt hàng

**Branch**: `feat/quote-checkout` | **Date**: 2026-12-25 | **Spec**: [spec.md](./spec.md)

## Summary

Hai đường mới: lấy báo giá và đặt hàng. Báo giá là chữ ký trên các số tiền khách đã thấy. Lúc đặt, máy chủ tính lại trong giao dịch và ký lại. Hai chữ ký khác nhau nghĩa là giá đã đổi.

## Technical Context

Express, Zod, PostgreSQL 17, React 19. Migration 0017, revision 14. Không thêm thư viện, không thêm biến môi trường.

**Constraints**: API và web triển khai cùng lúc, vì `POST /order/create` bị bỏ.

## Constitution Check

| Nguyên tắc | Kết quả |
| --- | --- |
| I. Dữ liệu ở yên trong shop | Đạt. Chữ ký gồm cả shop và khách |
| II. Test viết trước | Đạt |
| III. Tiền và kho luôn khớp | Đạt. Tính lại giá, giữ hàng và voucher trong một giao dịch |
| IV. Phụ thuộc hướng vào trong | Đạt |
| V. An toàn theo mặc định | Đạt. Giá từ trình duyệt không bao giờ được đọc |
| VI. Tài liệu đi cùng thay đổi | Đạt |

## Hợp đồng

### `POST /shops/:slug/checkout/quotes`

```json
{ "items": [{ "variantId": "9", "quantity": 1 }], "voucherCode": null, "branchId": "3" }
```

`branchId` là `null` khi khách chưa chọn điểm nhận. Khi đó trả đủ giá và danh sách điểm nhận, `quoteToken` là `null`.

```json
{ "data": {
  "quoteToken": "1766659500.k3J…", "expiresAt": "2026-12-25T10:45:00.000Z",
  "items": [{ "variantId": "9", "unitPrice": "100000.0000", "quantity": 1, "lineTotal": "100000.0000" }],
  "subtotalAmount": "100000.0000", "discountAmount": "0.0000", "totalAmount": "100000.0000",
  "paymentModes": ["cash_pickup", "vnpay"],
  "branches": [{ "id": "3", "name": "Quận 1", "address": "1 Lê Lợi", "missing": [] }]
} }
```

`missing` là các SKU mà điểm nhận không đủ. `paymentModes` là `["none"]` khi tổng bằng 0.

### `POST /shops/:slug/orders`

```json
{ "checkoutKey": "…", "quoteToken": "…", "branchId": "3", "recipientName": "Lan", "recipientPhone": "0900000000",
  "paymentMode": "cash_pickup", "voucherCode": null, "items": [{ "variantId": "9", "quantity": 1 }] }
```

Trả 200 `{ "data": { "id": "41", "paymentMode": "cash_pickup" } }`, cả lần đầu và khi gửi lại.

| Lỗi | Khi nào | Web làm gì |
| --- | --- | --- |
| 400 `INVALID_INPUT` | Sai dạng, trùng SKU | Báo tải lại giỏ |
| 403 `CUSTOMER_PROFILE_REQUIRED` | Phiên không phải của khách | Mời đăng nhập |
| 404 `STORE_CLOSED` | Shop đã đóng | Báo shop đóng |
| 409 `PRODUCT_UNAVAILABLE` | SKU không còn bán, `details` nêu dòng | Mời bỏ món đó |
| 409 `BRANCH_UNAVAILABLE` | Nơi đó không nhận khách | Chọn nơi khác |
| 409 `OUT_OF_STOCK` | Thiếu hàng, `details` nêu dòng | Lấy lại danh sách điểm nhận |
| 409 `VOUCHER_NOT_ELIGIBLE` | `details` có `not_usable`, `below_minimum`, `branch_excluded`, `used_up` hoặc `already_used` | Nêu lý do, cho bỏ mã |
| 409 `PRICE_CHANGED` | Số tiền khác báo giá | Hiện giá mới, chờ khách bấm lại |
| 409 `QUOTE_EXPIRED` | Quá 15 phút | Như trên |
| 409 `PAYMENT_MODE_UNAVAILABLE` | Cách trả không có trong báo giá | Chọn lại |
| 409 `TOO_MANY_OPEN_ORDERS` | Đã có ba đơn trả khi đến lấy chờ xác nhận | Mời xem đơn |
| 409 `CHECKOUT_KEY_REUSED` | Cùng khóa, khác nội dung | Báo xem lịch sử đơn |

## Dữ liệu

Migration 0017 thêm vào `orders`:

- `payment_mode`: `cash_pickup`, `vnpay`, `none` hoặc `NULL` cho đơn cũ. Ràng buộc: `none` khi và chỉ khi tổng bằng 0.
- `pickup_due_at`: hạn đến lấy, dùng từ T28.

## Lựa chọn

- **Chữ ký thay vì bảng báo giá.** Báo giá không giữ hàng nên không cần lưu. Không có dữ liệu phải dọn, và đọc giá không tạo lệnh ghi.
- **Không tách "giá đổi" với "chữ ký giả".** Cả hai đều dẫn tới lấy báo giá mới. Người giả chữ ký không được gì, vì giá luôn đọc từ cơ sở dữ liệu.
- **Luật voucher ở một chỗ.** Báo giá và lúc nhận voucher dùng chung một hàm, khác nhau ở khóa dòng.
- **Trần ba đơn chờ.** Đơn trả tiền mặt giữ hàng 2 giờ mà không tốn gì. Trần này chặn một tài khoản giữ hết hàng của shop.
