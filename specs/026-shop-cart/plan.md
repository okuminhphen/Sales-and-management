# Implementation Plan: Giỏ hàng chịu được mất mạng và shop đóng cửa

**Branch**: `feat/shop-cart` | **Date**: 2026-12-25 | **Spec**: [spec.md](./spec.md)

## Summary

Thay hai lệnh cộng dồn và đổi số lượng bằng một lệnh đặt số lượng đích, có so sánh với số khách đang thấy. Địa chỉ của shop đã đóng còn phục vụ một danh sách ngắn các đường đọc đơn.

## Technical Context

Express, PostgreSQL 17, React 19. Không đổi schema, không thêm thư viện.

**Constraints**: API và web triển khai cùng lúc, vì hai đường cũ của giỏ bị bỏ.

## Constitution Check

| Nguyên tắc | Kết quả |
| --- | --- |
| I. Dữ liệu ở yên trong shop | Đạt. Mọi câu lệnh nêu shop |
| II. Test viết trước | Đạt |
| III. Tiền và kho luôn khớp | Đạt. Giỏ không giữ hàng, checkout vẫn tính lại giá |
| IV. Phụ thuộc hướng vào trong | Đạt |
| V. An toàn theo mặc định | Đạt. Shop đóng dùng danh sách cho phép, đường mới mặc định bị chặn |
| VI. Tài liệu đi cùng thay đổi | Đạt |

## Hợp đồng

`PUT /shops/:slug/cart/items/:variantId` nhận `{ "quantity": 3, "from": 1 }`. `from` bằng 0 khi SKU chưa có trong giỏ.

| Kết quả | Trả về |
| --- | --- |
| Đã ghi, hoặc giỏ đã có đúng số này | 200 `{ "data": { "quantity": 3 } }` |
| Giỏ đã đổi ở nơi khác | 409 `CART_CHANGED` |
| SKU không bán, hoặc của shop khác | 404 `VARIANT_UNAVAILABLE` |
| Số lượng hoặc mã sai | 400 `INVALID_INPUT` |

`GET /shops/:slug` thêm `open`. Shop đóng trả `{ storeId, slug, name, open: false, page: null }`. Đường không được phép ở shop đóng trả 404 `STORE_CLOSED`.

## Lựa chọn

| Việc | Chọn | Lý do |
| --- | --- | --- |
| Chống cộng hai lần | So sánh rồi ghi | Không cần bảng khóa riêng, gửi lại luôn an toàn |
| Biết shop từng mở | Shop có hồ sơ khách | Hồ sơ chỉ tạo được khi shop mở. Không cần cột mới |
| Bấm lại sau khi mất câu trả lời | Đọc giỏ, so với số đích đã lưu | Phân biệt được lệnh đã tới hay chưa |
