# UI Refresh Migration Notes

Ngày hoàn thành: 2026-10-01

## User-facing changes

- Storefront mới gồm navigation responsive, editorial home, catalog/detail/cart,
  auth/account/order/payment, About, Contact và Not Found.
- Admin mới gồm login, role-aware shell, dashboard, charts và toàn bộ operation
  catalog/organization/order/stock/transfer.
- Shared tokens và primitives cung cấp focus, status, feedback, surface, button,
  tooltip, form, table và dialog behavior nhất quán.

## Compatibility

- URL customer giữ nguyên. /admin/products được tương thích bằng redirect về
  /admin?tab=products.
- Redux/auth/API/database contract không đổi bởi visual migration.
- Bootstrap vẫn tồn tại cho legacy islands; UI mới dùng scoped HappyShop styles.
- Branch update và stock request payload đã được siết theo V2 contract sau database
  refactor; lỗi server được hiển thị inline.

## Removed/deprecated paths

- Legacy standalone admin account/conversation/notification files không còn
  consumer đã được loại bỏ trong initiative.
- Operation screens mới không dùng @ts-nocheck; chat realtime cũng đã typed.

## Remaining non-blocking debt

- React vendor chunk 524.77 kB; cần đánh giá dependency/vendor strategy riêng.
- E2E accessibility và visual regression automation chưa có trong repo.

