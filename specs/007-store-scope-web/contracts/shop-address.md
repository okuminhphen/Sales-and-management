# Contract: Địa chỉ của shop

## Web

| Địa chỉ | Shop |
| --- | --- |
| `/s/{slug}/…` | Shop có `slug` đó. `slug` gồm chữ thường, số và gạch nối đơn |
| Còn lại | HappyShop. `/admin` và `/studio` chỉ có ở đây |

Khóa lưu trên trình duyệt: HappyShop dùng tên cũ (`token`, `user`, `role`, `userId`, `guest_cart`, `product-directory-anchors`). Shop khác thêm
`shop:{slug}:` phía trước.

## API

`GET /api/v1/shops/{slug}` không cần đăng nhập:

```json
{ "data": { "storeId": "7", "slug": "may-wear", "name": "Mây" } }
```

`/api/v1/shops/{slug}/…` nhận mọi route đang có dưới `/api/v1/…`, chạy trong shop đó. Dữ liệu gửi và nhận giữ nguyên.

| Trường hợp | Kết quả |
| --- | --- |
| Shop không tồn tại, chưa xuất bản, tạm ngưng hoặc `slug` sai định dạng | 404 `STORE_NOT_FOUND`, giống nhau cho mọi route |
| Tài khoản không có hồ sơ hoặc vai trò trong shop | 401 như phiên hết hạn |
| Không đọc được shop | 503 `STORE_UNAVAILABLE` |
| Đường dẫn cũ không có shop | HappyShop, không đổi |

`POST /api/v1/shops/{slug}/login` tạo hồ sơ khách ở shop khi tài khoản khách đăng nhập đúng bằng email lần đầu.

`GET /api/v1/payment-return` đưa khách về `/s/{slug}/payment-status?orderId=…`, hoặc `/payment-status?orderId=…` khi đơn của HappyShop.
