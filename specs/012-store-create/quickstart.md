# Quickstart: kiểm chứng tạo shop

Cần PostgreSQL 17 với database trống tên kết thúc bằng `_test`, đặt các biến `DATABASE_*`, `JWT_SECRET` và `RUN_DATABASE_V2_TESTS=true` như trong
[local-development](../../docs/process/local-development.md).

```powershell
npm run db:v2:validate
npm run test --workspace @sales/api -- tests/integration/storeCreate.test.ts tests/integration/storeStudio.test.ts
npm run test --workspace @sales/web -- tests/unit/storeStudio.test.tsx
```

Kết quả mong đợi: shop mới ở cả bốn giải pháp có danh mục, lệnh trùng cho một shop, và bước ghi nào hỏng cũng không để lại gì.

## Nâng cấp database đang có

1. Dừng API và các worker.
2. Chạy `npm run db:migrate --workspace @sales/api`. Lệnh chỉ chạy migration 0010.
3. Khởi động lại API. Danh mục cũ giữ nguyên tên và thứ tự.

API mới không khởi động khi còn thiếu migration 0010.
