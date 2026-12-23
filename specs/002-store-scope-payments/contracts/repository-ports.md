# Contract: Port của application

HTTP không đổi, xem [danh mục endpoint](../../../docs/api/endpoints.md). `scope` là `StoreScope`.

| Port | Hàm | Khi bản ghi thuộc shop khác |
| --- | --- | --- |
| `VnPayAttemptV2Repository` | `reserve(scope, input)` | `forbidden`, giống đơn không tồn tại |
| `PaymentStatusRepository` | `read(scope, orderId)` | không có khoản trả hoặc hoàn |
| `VnPayPaymentCallbackV2Repository` | `apply(callback)` | shop lấy từ khoản thanh toán |
| `SequelizePaymentStatusV2Repository` | `orderForVnPayPayment(paymentId)` | không nhận shop, xem [R4](../research.md) |
| `DeliveryShipmentV2Repository` | `create(scope, input)` | `order_not_found` |
| `SequelizeInventoryReturnRestockV2Repository` | `restockReturnItem(scope, …)` | `return_item_not_ready` |

`VnPayAttemptV2Service.reserve` và `PaymentStatusV2Service.read` giữ chữ ký và truyền access context làm `scope`.
`DeliveryShipmentV2Service.create` nhận thêm `scope` ở đầu.
