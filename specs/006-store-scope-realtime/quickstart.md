# Quickstart: kiểm chứng kết nối realtime theo shop

Cần PostgreSQL 17 với database trống tên kết thúc bằng `_test`, đặt các biến `DATABASE_*`, `JWT_SECRET` và `RUN_DATABASE_V2_TESTS=true` như trong
[local-development](../../docs/process/local-development.md).

```powershell
npm run test --workspace @sales/api -- tests/integration/storeScopeRealtime.test.ts
npm run test --workspace @sales/web -- tests/unit/chatServerDisconnect.test.tsx
```

Kết quả mong đợi: tin chỉ tới đúng shop, kết nối mất quyền bị ngắt, chat tự nối lại hoặc hiện thông báo.

## Thử tay trên HappyShop

1. Đăng nhập, mở khung **Hỗ trợ** ở hai tab và gửi một tin. Tab kia nhận ngay.
2. Đổi `customers.status` của khách đó thành `inactive`. Sau khoảng 30 giây cả hai tab báo chưa đồng bộ được tin mới.
3. Đổi lại thành `active` và bấm **Thử đồng bộ hội thoại**. Chat chạy lại.
