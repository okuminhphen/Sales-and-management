# Data Model: Khách hàng và đơn hàng tách theo từng shop

Không đổi schema. Định nghĩa đầy đủ nằm trong [migration 0008](../../apps/api/src/database/v2/migrations/0008-store-scope.ts)
và [DBML](../../docs/database-v2/README.md). Bảng dưới chỉ liệt kê phần tính năng này dựa vào.

| Bảng | Khóa duy nhất trong shop | Cha phải cùng shop |
| --- | --- | --- |
| `customers` | `account_id` | không có |
| `carts` | khách | `customers` |
| `cart_items` | giỏ và biến thể | `carts`, `product_variants` |
| `vouchers` | `code` | không có |
| `voucher_branches` | voucher và chi nhánh | `vouchers`, `branches` |
| `voucher_redemptions` | đơn | `vouchers`, `orders`, `customers` |
| `orders` | `code`, `checkout_key` | `customers`, `branches` |
| `order_items` | không có | `orders`, `products`, `product_variants` |
| `order_status_history` | không có | `orders` |
| `inventory_reservations` | `idempotency_key` | `inventories`, `order_items` |
| `inventory_movements` | `idempotency_key` | `branches`, `product_variants`, `order_items` |
| `outbox_events` | không có, `event_id` duy nhất toàn hệ thống | không có |

## Quy tắc ghi

- `store_id` phải có trong mọi lệnh INSERT. Giá trị mặc định trong DB là `happyshop` và sẽ bị bỏ ở T09b.
- `accounts`, `account_roles` và `payment_methods` dùng chung, không thuộc shop. Vai trò `CUSTOMER` cấp toàn hệ thống,
  quyền mua đến từ hồ sơ khách tại shop.

## Trạng thái

Không thêm trạng thái. Đơn, voucher và giữ hàng chuyển trạng thái như [spec đơn hàng](../../docs/specs/orders-fulfillment.md)
và [spec giỏ hàng](../../docs/specs/cart-checkout.md).
