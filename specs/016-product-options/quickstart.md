# Quickstart: kiểm chứng sản phẩm có lựa chọn

Cần PostgreSQL 17 với database trống tên kết thúc bằng `_test`, đặt các biến `DATABASE_*`, `JWT_SECRET` và `RUN_DATABASE_V2_TESTS=true` như trong
[local-development](../../docs/process/local-development.md).

```powershell
npm run db:v2:validate
npm run test --workspace @sales/api -- tests/integration/storeProducts.test.ts tests/integration/multiStoreSchema.test.ts
```

Kết quả mong đợi: C1, C2, C3, C4 và C6 xanh, SKU không chọn được giá trị của sản phẩm hoặc shop khác.

## Nâng cấp database đang có

1. Dừng API, các worker và AI service.
2. Chạy `npm run db:migrate --workspace @sales/api`. Database thử có 100.000 sản phẩm và 500.000 đơn mất khoảng 4 giây.
3. Khởi động lại bằng phiên bản mới.

Migration chạy trong một giao dịch, lỗi giữa chừng thì database trở về như trước. Quay lại phiên bản cũ sau khi nâng cấp cần khôi phục bản sao lưu, vì API cũ đọc `size_name_snapshot`.
