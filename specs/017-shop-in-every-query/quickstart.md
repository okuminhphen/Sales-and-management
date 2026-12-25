# Quickstart: kiểm chứng mỗi câu truy vấn nêu shop

Cần PostgreSQL 17 với database trống tên kết thúc bằng `_test`, đặt các biến `DATABASE_*`, `JWT_SECRET` và `RUN_DATABASE_V2_TESTS=true` như trong
[local-development](../../docs/process/local-development.md).

```powershell
npm run test --workspace @sales/api -- tests/unit/shopScopeOfSql.test.ts
```

```powershell
npm run test:integration --workspace @sales/api
```

Kết quả mong đợi: mọi test xanh. Để thấy kiểm tra hoạt động, xóa `store_id = ? AND` cùng giá trị của nó ở một câu trong `own-review-v2.repository.ts`
rồi chạy `tests/integration/databaseV2ReviewCommand.test.ts`. Test đỏ với `does not say which shop: reviews`. Nhớ hoàn lại.

## Nâng cấp database đang có

1. Dừng API, các worker và AI service.
2. Chạy `npm run db:migrate --workspace @sales/api`. Lệnh chỉ chạy migration 0014.
3. Khởi động lại bằng phiên bản mới. Dữ liệu giữ nguyên.

API mới không khởi động khi còn thiếu migration 0014.
