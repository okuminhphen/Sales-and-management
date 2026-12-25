# Quickstart: kiểm chứng khóa của dữ liệu shop

Cần PostgreSQL 17 với database trống tên kết thúc bằng `_test`, đặt các biến `DATABASE_*`, `JWT_SECRET` và `RUN_DATABASE_V2_TESTS=true` như trong
[local-development](../../docs/process/local-development.md).

```powershell
npm run db:v2:validate
npm run test --workspace @sales/api -- tests/integration/multiStoreSchema.test.ts tests/integration/databaseV2FullSchema.test.ts tests/unit/databaseV2ShopScope.test.ts
```

Kết quả mong đợi: mọi khóa chính của bảng thuộc shop mở đầu bằng `store_id`, trừ `account_roles`, và khóa trong DBML khớp database.

## Nâng cấp database đang có

1. Dừng API, các worker và AI service.
2. Chạy `npm run db:migrate --workspace @sales/api`. Lệnh chỉ chạy migration 0012. Database thử có 500.000 đơn mất khoảng 6 giây.
3. Khởi động lại bằng phiên bản mới. Dữ liệu giữ nguyên.

API mới không khởi động khi còn thiếu migration 0012. Khi đã có server thật, migration này chặn mọi lệnh đọc và ghi cho tới khi xong. Lúc đó chọn giờ vắng để dừng dịch vụ.
