# Data Model: Đánh giá, yêu thích, hội thoại và thông báo tách theo từng shop

Không đổi schema. Định nghĩa đầy đủ nằm trong [migration 0008](../../apps/api/src/database/v2/migrations/0008-store-scope.ts).

| Bảng | Khóa duy nhất | Cha phải cùng shop |
| --- | --- | --- |
| `reviews` | khách và sản phẩm | `customers`, `products`, `order_items` |
| `customer_product_stats` | khách và sản phẩm | `customers`, `products` |
| `behavior_events` | không có | `customers`, `products` |
| `conversations` | không có | `customers`, `branches` |
| `messages` | hội thoại và số thứ tự, hội thoại và `dedup_key` | `conversations` |
| `conversation_events` | hội thoại và `command_key` | `conversations`, `branches` |
| `notifications` | không có | không có, `recipient_account_id` trỏ tới tài khoản chung |

Khách, sản phẩm và hội thoại đã thuộc một shop, nên các khóa gắn với chúng không cần thêm `store_id`.
`store_id` phải có trong mọi lệnh INSERT. Không thêm trạng thái mới, xem [engagement](../../docs/specs/engagement.md)
và [conversation](../../docs/specs/conversation.md).
