# Contract: Port của application

HTTP không đổi, xem [danh mục endpoint](../../../docs/api/endpoints.md). Thay đổi chỉ nằm ở port nội bộ.
`scope` là `StoreScope`. `V2AccessContext` dùng được trực tiếp làm `scope`.

| Port | Hàm | Khi bản ghi thuộc shop khác |
| --- | --- | --- |
| `CustomerAuthV2Repository` | `registerVerifiedCustomer(scope, input)` | không áp dụng, email là toàn hệ thống |
| | `findCredentialByEmailOrPhone(scope, identifier)` | `null` |
| `CustomerProfileV2Repository` | `findByAccountAndCustomerId(scope, …)`, `updateOwnProfile(scope, input)` | `null` |
| `CartQueryV2Repository` | `listByCustomerId(scope, …)` | trang rỗng |
| `CartMutationV2Repository` | `add(scope, …)` | `variant_unavailable` |
| | `update(scope, …)`, `remove(scope, …)` | `item_not_found` |
| `CartVariantV2Resolver` | `findActiveId(scope, …)` | `null` |
| `VoucherDirectoryV2Repository` | `listActiveOnlineVouchers(scope)` | không liệt kê |
| `OrderCheckoutV2Repository` | `checkoutOnlinePickup(scope, input)` | `product_unavailable`, `branch_unavailable`, `voucher_not_eligible` hoặc `checkout_unavailable` khi là khách |
| `OrderConfirmationV2Repository` | `findBranch(scope, id)`, `confirm(scope, command)` | `null`, service trả `order_not_found` |
| `OrderCancellationV2Repository` | `findBranch(scope, id)`, `cancel(scope, command)` | `null`, service trả `order_not_found` |
| `OrderQueryV2Repository` | `list(scope, read, …)`, `detail(scope, id, read)` | không liệt kê, `null` |
| `InventoryReservationV2Repository` | `reserveOrderItem(scope, input)` | `order_item_not_reservable` |
| Giữ hàng: xác nhận, nhả, xuất | tham số đầu là `scope` | `reservation_not_found` |
| `InventoryReservationExpiryV2Repository` | `findNextCandidate(afterId)` trả `{ storeId, reservationId }` | quét mọi shop |
| | `expireCandidate(scope, reservationId)` | `skipped` |

Service nhận `V2AccessContext` giữ nguyên chữ ký. `CustomerAuthV2Service.register`, `CustomerAuthV2Service.login`,
`VoucherDirectoryV2Service.listActiveOnline` và các service giữ hàng nhận thêm `scope` ở đầu.

Route công khai (`/register`, `/login`, `/voucher/read`) lấy `scope` từ `StoreScopeResolver`. Resolver lỗi thì trả 503 với
nội dung "unavailable" sẵn có của route.
