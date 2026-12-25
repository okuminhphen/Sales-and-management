# Quickstart: kiểm chứng danh sách của shop lớn

Cần PostgreSQL 17 với database trống tên kết thúc bằng `_test`, đặt các biến `DATABASE_*`, `JWT_SECRET` và `RUN_DATABASE_V2_TESTS=true` như trong
[local-development](../../docs/process/local-development.md).

```powershell
npm run db:v2:validate
npm run test --workspace @sales/api -- tests/integration/storeListIndexes.test.ts tests/integration/databaseV2FullSchema.test.ts
```

Kết quả mong đợi: ba danh sách đơn và danh sách sản phẩm chỉ có hai bước `Limit` và `Index Scan`, và mọi index trong DBML có thật.

## Nâng cấp database đang có

1. Dừng API, các worker và AI service.
2. Chạy `npm run db:migrate --workspace @sales/api`. Lệnh chỉ chạy migration 0011. Database thử có 500.000 đơn mất khoảng 5 giây.
3. Khởi động lại API và AI service bằng phiên bản mới. Đơn và sản phẩm giữ nguyên.

API mới không khởi động khi còn thiếu migration 0011. AI service bản cũ vẫn trả đúng kết quả, nhưng gợi ý cho khách chậm đi khi có nhiều đơn.

Khi đã có server thật, tạo index trong giao dịch sẽ chặn đặt đơn cho tới khi xong. Lúc đó chọn giờ vắng để dừng dịch vụ.
