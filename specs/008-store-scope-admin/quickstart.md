# Quickstart: kiểm chứng khu quản trị theo shop

Cần PostgreSQL 17 với database trống tên kết thúc bằng `_test`, đặt các biến `DATABASE_*`, `JWT_SECRET` và `RUN_DATABASE_V2_TESTS=true` như trong
[local-development](../../docs/process/local-development.md).

```powershell
npm run test --workspace @sales/api -- tests/unit/storeAdminRouter.test.ts tests/integration/storeScopeAdmin.test.ts
npm run test --workspace @sales/web -- tests/unit/shop
```

Kết quả mong đợi: chủ và nhân viên chỉ làm việc được ở shop của mình, shop nháp không trả gì cho người ngoài, `/admin` vẫn là HappyShop.

## Thử tay

1. Tạo hai shop nháp bằng hai tài khoản trong Studio (`V2_STORE_STUDIO_ENABLED` và `VITE_STORE_STUDIO_ENABLED`).
2. Ở danh sách cửa hàng, bấm **Quản lý bán hàng**. Đăng nhập, rồi thêm danh mục, sản phẩm và chi nhánh.
3. Sửa số trong địa chỉ sang shop kia. Trang yêu cầu đăng nhập và từ chối tài khoản này.
4. Mở `/api/v1/stores/{số}/product/read` khi chưa đăng nhập. Nhận 401.
5. Mở `/admin` bằng tài khoản của HappyShop. Mọi thứ như trước.
