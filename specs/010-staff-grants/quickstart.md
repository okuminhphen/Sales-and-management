# Quickstart: kiểm chứng quyền nhân viên

Cần PostgreSQL 17 với database trống tên kết thúc bằng `_test`, đặt các biến `DATABASE_*`, `JWT_SECRET` và `RUN_DATABASE_V2_TESTS=true` như trong
[local-development](../../docs/process/local-development.md).

```powershell
npm run test --workspace @sales/api -- tests/unit/staffGrants.test.ts tests/integration/staffGrants.test.ts tests/integration/databaseV2Seed.test.ts
npm run test --workspace @sales/web -- tests/unit/admin tests/unit/admin-operations tests/unit/shop
```

Kết quả mong đợi: mỗi chủ chỉ cấp được quyền trong shop mình, nhân viên chỉ làm được việc của vai trò, thu hồi có hiệu lực ngay.

## Thử tay

1. Chạy lại `npm run db:seed --workspace @sales/api` để ba vai trò có quyền.
2. Vào khu quản trị bằng tài khoản chủ shop, mở **Chi nhánh**, chọn một chi nhánh, thêm nhân viên rồi mở hồ sơ.
3. Bấm **Liên kết tài khoản**, nhập email nhân viên đã đăng ký. Chọn **Nhân viên bán hàng** và lưu.
4. Ở trình duyệt khác, đăng nhập bằng tài khoản nhân viên. Menu có Tổng quan, Tồn kho, Đơn hàng.
5. Quay lại hồ sơ, chọn **Không có quyền** và lưu. Bên kia bấm một mục bất kỳ thì về trang đăng nhập.
