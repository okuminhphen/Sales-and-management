# Quickstart: kiểm chứng trang mua hàng theo shop

Cần PostgreSQL 17 với database trống tên kết thúc bằng `_test`, đặt các biến `DATABASE_*`, `JWT_SECRET` và `RUN_DATABASE_V2_TESTS=true` như trong
[local-development](../../docs/process/local-development.md).

```powershell
npm run test --workspace @sales/api -- tests/integration/storeScopeWeb.test.ts
npm run test --workspace @sales/web -- tests/unit/shop
```

Kết quả mong đợi: mỗi shop chỉ có dữ liệu của mình, shop chưa mở trả 404, đăng nhập lần đầu tạo hồ sơ, địa chỉ cũ vẫn là HappyShop.

## Thử tay

Chưa có nút xuất bản (T14), nên trên database thử phải tự mở shop:

```sql
UPDATE storefronts SET live_revision_id = draft_revision_id WHERE store_id = (SELECT id FROM stores WHERE slug = 'may-wear');
```

1. Mở `/s/may-wear` và `/` ở hai tab. Sản phẩm, tên và giỏ khác nhau.
2. Đăng nhập ở `/s/may-wear/login` bằng tài khoản HappyShop. Vào được, giỏ trống, không có số điện thoại cũ.
3. Đăng xuất ở `/s/may-wear`. Tab HappyShop vẫn đăng nhập.
4. Đặt `live_revision_id` về `NULL` và tải lại. Trang báo không tìm thấy cửa hàng.
