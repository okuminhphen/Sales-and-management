# Implementation Plan: Xác nhận, bàn giao và tự hủy đơn

**Branch**: `feat/pickup-handover` | **Date**: 2026-12-25 | **Spec**: [spec.md](./spec.md)

## Summary

Một repository giữ toàn bộ vòng đời đơn nhận tại cửa hàng. Lệnh nào cũng khóa theo cùng thứ tự, đọc lại tiền và hàng, rồi mới ghi. Ba bộ code cũ cho xác nhận, hủy và hết hạn được gộp vào đây.

## Technical Context

Express, Zod, PostgreSQL 17, React 19. Không đổi schema, không thêm thư viện, không thêm biến môi trường.

**Constraints**: API, worker và web triển khai cùng lúc, vì hai đường `/order/:orderId/confirm` và `/order/:orderId/cancel` bị bỏ.

## Constitution Check

| Nguyên tắc | Kết quả |
| --- | --- |
| I. Dữ liệu ở yên trong shop | Đạt. Đơn của shop khác trả 404 |
| II. Test viết trước | Đạt |
| III. Tiền và kho luôn khớp | Đạt. Khoản thu, trừ kho, voucher và trạng thái trong một giao dịch |
| IV. Phụ thuộc hướng vào trong | Đạt |
| V. An toàn theo mặc định | Đạt. Chưa rõ tiền thì từ chối |
| VI. Tài liệu đi cùng thay đổi | Đạt |

## Hợp đồng

Bốn đường dưới `/api/v1/stores/:storeId`. HappyShop gọi không kèm `/stores/:storeId`. Cần `order.manage.branch` đúng chi nhánh hoặc `order.manage.global`.

| Lệnh | Body | Từ | Đến |
| --- | --- | --- | --- |
| `POST /orders/:orderId/confirm` | `{}` | pending / unfulfilled | confirmed / preparing |
| `POST /orders/:orderId/ready` | `{}` | confirmed / preparing, hoặc đơn cũ confirmed / unfulfilled | confirmed / ready_for_pickup |
| `POST /orders/:orderId/handover` | `{ "cashReceived": "150000.0000" }`, hoặc `null` khi không thu tiền mặt | confirmed / ready_for_pickup | completed / fulfilled |
| `POST /orders/:orderId/cancel` | `{ "reason": "…" }` | mọi bước trước bàn giao | cancelled / cancelled |

Trả 200, kể cả khi lệnh đó đã làm rồi:

```json
{ "data": { "id": "41", "status": "confirmed", "fulfillmentStatus": "preparing", "pickupDueAt": "2026-12-27T10:00:00.000Z" } }
```

| Lỗi | Khi nào |
| --- | --- |
| 400 `INVALID_INPUT` | Sai dạng, thiếu lý do hủy |
| 403 `FORBIDDEN` | Không có quyền ở chi nhánh của đơn |
| 404 `ORDER_NOT_FOUND` | Không có đơn này trong shop |
| 409 `ORDER_STATE_CHANGED` | Đơn không ở bước cho phép lệnh này |
| 409 `PAYMENT_NOT_SETTLED` | Chưa trả đủ, hoặc có giao dịch hay khoản hoàn chưa rõ |
| 409 `HOLD_EXPIRED` | Hàng không còn được giữ |
| 409 `CASH_AMOUNT_MISMATCH` | Số tiền nhận khác tổng đơn |
| 409 `PAYMENT_UNRESOLVED` | Hủy khi shop còn giữ tiền của khách hoặc giao dịch chưa rõ |

## Lựa chọn

- **Khóa đơn trước, rồi voucher, thanh toán, kho, hàng giữ.** Cùng thứ tự với IPN và đặt hàng, nên không khóa chéo.
- **Tự hủy cả đơn thay vì chỉ nhả hàng.** Trước đây worker nhả từng dòng, đơn còn lại không dùng được và voucher bị giữ mãi.
- **Nhập lại số tiền khi thu.** Server so với tổng đơn. Màn hình cũ hiện số sai thì lệnh bị từ chối thay vì ghi sai sổ.
- **Mã khoản thu tiền mặt suy từ mã đơn.** Dù có lỗi ở đâu, một đơn cũng không thể có hai khoản thu tiền mặt.
