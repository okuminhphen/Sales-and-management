# HTTP: tạo và liệt kê shop

Dưới `/api/v1`, cần Bearer. Lỗi có dạng `{error: {code, message, requestId}}`. Chỉ có khi bật `V2_STORE_STUDIO_ENABLED`.

## `POST /stores`

Header `Idempotency-Key`. Body `{name, slug, industryCode}`, không nhận trường khác. Trả 201, gửi lại cùng khóa cũng trả 201 với cùng nội dung:

```json
{ "data": { "storeId": "42", "slug": "goc-pho", "draftRevisionId": "57", "version": "1" } }
```

`slug` là trường mới. `version` là phiên bản lúc tạo, không phải phiên bản hiện tại. Trang nháp nằm ở `/studio/{storeId}`.

| Mã | Khi nào |
| --- | --- |
| 400 `INVALID_STUDIO_INPUT` | Tên, địa chỉ, giải pháp hoặc khóa sai |
| 403 `VERIFIED_ACCOUNT_REQUIRED`, `STORE_SUSPENDED` | Tài khoản chưa xác minh, hoặc gửi lại cho shop đang tạm ngưng |
| 409 `SLUG_TAKEN`, `IDEMPOTENCY_CONFLICT`, `SOLUTION_UNAVAILABLE` | Địa chỉ đã có chủ, cùng khóa khác nội dung, giải pháp ngừng nhận shop mới |

## `GET /me/stores`

Shop mới nhất trước. `role` là trường mới, và danh sách có thêm shop tài khoản đang làm nhân viên.

```json
{ "data": [{ "storeId": "42", "name": "Góc Phố", "slug": "goc-pho", "industryCode": "general", "status": "active", "role": "STORE_OWNER" }] }
```

`role` là `STORE_OWNER` hoặc mã vai trò nhân viên như `SALES_STAFF`. Chỉ `STORE_OWNER` mở được `/stores/{storeId}/storefront`.
