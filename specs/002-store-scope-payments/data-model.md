# Data Model: Thanh toán, trả hàng và giao hàng tách theo từng shop

Không đổi schema. Định nghĩa đầy đủ nằm trong [migration 0008](../../apps/api/src/database/v2/migrations/0008-store-scope.ts).

| Bảng | Duy nhất trong shop | Duy nhất toàn hệ thống | Cha phải cùng shop |
| --- | --- | --- | --- |
| `payments` | `provider` và `provider_transaction_id` | `merchant_reference` | `orders` |
| `payment_events` | `provider` và `event_key` | không có | `payments` |
| `refunds` | `idempotency_key` | không có | `payments`, `returns` |
| `returns` | `code`, `request_key` | không có | `orders`, `branches` |
| `return_items` | phiếu và dòng đơn | không có | `returns`, `order_items` |
| `shipments` | đơn | `provider_request_key`, `provider` và `provider_order_id` | `orders` |
| `inventory_movements` | `idempotency_key` | không có | `branches`, `product_variants`, `return_items` |

`payment_methods` dùng chung cho mọi shop.

`store_id` phải có trong mọi lệnh INSERT. Không thêm trạng thái mới, xem [spec thanh toán](../../docs/specs/payment-vnpay.md)
và [spec đơn hàng](../../docs/specs/orders-fulfillment.md).
