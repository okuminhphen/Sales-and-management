# Quickstart: kiểm chứng lệnh ghi phải nêu shop

Cần PostgreSQL 17 với database trống tên kết thúc bằng `_test`, đặt các biến `DATABASE_*`, `JWT_SECRET` và `RUN_DATABASE_V2_TESTS=true` như trong
[local-development](../../docs/process/local-development.md).

```powershell
npm run db:v2:validate
npm run test --workspace @sales/api -- tests/unit/databaseV2ShopScope.test.ts tests/integration/multiStoreSchema.test.ts
```

Kết quả mong đợi: không cột `store_id` nào còn mặc định, lệnh ghi thiếu shop bị từ chối ở cả SQL và model.

## Nâng cấp database đang có

1. Dừng API và các worker.
2. Chạy `npm run db:migrate --workspace @sales/api`. Lệnh chỉ chạy migration 0009.
3. Khởi động lại API. Đơn, sản phẩm và khách hàng cũ vẫn thuộc shop như trước.

API mới không khởi động khi còn thiếu migration 0009.
