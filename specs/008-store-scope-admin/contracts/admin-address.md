# Contract: Địa chỉ khu quản trị

## Web

| Địa chỉ | Shop |
| --- | --- |
| `/stores/{storeId}/admin…` | Shop có số đó, kể cả bản nháp. `storeId` là số nguyên dương viết chuẩn |
| `/admin…` | HappyShop |

Khóa phiên: HappyShop giữ `adminToken`, `adminInfo` và `catalog-create-recovery`. Khu quản trị theo số thêm `store:{storeId}:` phía trước.

## API

`/api/v1/stores/{storeId}/…` nhận mọi route đang có dưới `/api/v1/…`, chạy trong shop đó.

`GET /api/v1/stores/{storeId}`:

```json
{ "data": { "storeId": "7", "slug": "may-wear", "name": "Mây", "open": false } }
```

`open` là shop đang có trang mua hàng công khai ở `/s/{slug}`.

| Trường hợp | Kết quả |
| --- | --- |
| `POST /admin/login` | Không cần phiên. Sai mật khẩu, không có vai trò ở shop này hoặc shop không tồn tại đều là 401 giống nhau |
| Yêu cầu khác, chưa đăng nhập, chỉ là khách, không có vai trò hoặc shop không tồn tại | 401 `UNAUTHENTICATED` |
| Có vai trò nhưng thiếu quyền thao tác | 403 như trước |
| `storeId` sai định dạng | 404 `STORE_NOT_FOUND` |
| Không đọc được quyền | 503 `AUTHORIZATION_UNAVAILABLE` |

Studio giữ `/api/v1/stores/{storeId}/storefront…` với phiên của chủ shop như [M1a](../../../docs/platform/studio-m1a.md).
