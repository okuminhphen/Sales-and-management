# Quickstart: kiểm chứng chuyển shop

```powershell
npm run test --workspace @sales/web -- tests/unit/storePortfolio.test.tsx tests/unit/storeStudio.test.tsx tests/unit/studioGuide.test.tsx tests/unit/shop tests/unit/admin
```

Test API cần PostgreSQL 17 với database trống tên kết thúc bằng `_test`, đặt biến như trong [local-development](../../docs/process/local-development.md):

```powershell
npm run test --workspace @sales/api -- tests/integration/storeAccess.test.ts tests/integration/storeScopeAdmin.test.ts
```

## Xem bằng tay

1. Bật `V2_STORE_STUDIO_ENABLED` và `VITE_STORE_STUDIO_ENABLED`, chạy API và web, đăng ký một tài khoản rồi mở `/studio`.
2. Tạo hai shop khác giải pháp. Thử lại địa chỉ của shop đầu: lỗi hiện ở ô địa chỉ, tên và thẻ đã chọn giữ nguyên.
3. Bấm **Quản lý bán hàng** của shop đầu: vào thẳng khu quản trị, đầu trang có tên và địa chỉ. Bấm **Đổi cửa hàng** trong menu tài khoản rồi mở shop thứ hai.
4. Điền dở form tạo, xóa `token` trong `sessionStorage` rồi bấm tạo. Đăng nhập lại: form còn nguyên.
5. Mở hai shop từ danh sách rồi đăng xuất ở một shop. Mở địa chỉ quản trị của shop kia: phải đăng nhập lại.
