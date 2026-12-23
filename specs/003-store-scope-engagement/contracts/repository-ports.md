# Contract: Port của application

HTTP không đổi, xem [danh mục endpoint](../../../docs/api/endpoints.md). `scope` là `StoreScope`, luôn là tham số đầu.

| Port | Hàm | Khi bản ghi thuộc shop khác |
| --- | --- | --- |
| `BehaviorV2Repository` | `recordView`, `toggleLike`, `getLikeStatus` | `false` hoặc `null` |
| `FavoritesRepository` | `set`, `list` | `null`, danh sách trống |
| `ReviewCommandV2Repository` | `create` | `product_not_found` |
| `ReviewQueryV2Repository` | `listByProductId` | danh sách trống, `totalItems` bằng 0 |
| `OwnReviewRepository` | `find`, `update`, `remove` | `null`, `false` |
| `ConversationOpenV2Repository` | `openOrGetActive` | `customer_unavailable` |
| `ConversationMessageV2Repository` | `sendCustomerMessage`, `listCustomerMessages` | `conversation_not_found` |
| `ConversationHandoffV2Repository` | `requestCustomerHandoff` | `conversation_not_found` |
| `NotificationV2Repository` | `listOwn`, `countUnreadOwn`, `markOwnRead` | không tính, `notification_not_found` |

Service giữ chữ ký và truyền access context làm `scope`. Riêng `ReviewQueryV2Service.listByProductId` nhận thêm `scope`,
và `createReviewV2Router` nhận thêm `store: StoreScopeResolver`.
