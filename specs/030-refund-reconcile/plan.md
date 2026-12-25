# Implementation Plan: Hoàn tiền, đơn có sự cố và đối soát VNPay

**Branch**: `feat/refund-reconcile` | **Date**: 2026-12-26 | **Spec**: [spec.md](./spec.md)

## Summary

Khoản hoàn dùng chung khóa đơn với các bước xử lý đơn. Một worker mới hỏi VNPay về khoản chưa rõ và ghi kết quả qua đúng đường của IPN.

## Technical Context

Express, Zod, PostgreSQL 17, React 19. Schema revision 16: cột `payments.next_check_at` và index cho worker. Không thêm thư viện.

**Constraints**: API, worker và web triển khai cùng lúc. Worker mới cần `PAYMENT_CONFIG_KEY` và `VNP_API_URL`.

## Constitution Check

| Nguyên tắc | Kết quả |
| --- | --- |
| I. Dữ liệu ở yên trong shop | Đạt. Worker tìm trên mọi shop, sau đó chỉ làm trong shop của khoản |
| II. Test viết trước | Đạt |
| III. Tiền và kho luôn khớp | Đạt. Hoàn tất khoản hoàn, hủy đơn, nhả hàng và voucher trong một giao dịch |
| IV. Phụ thuộc hướng vào trong | Đạt |
| V. An toàn theo mặc định | Đạt. Câu trả lời lạ được coi là chưa biết |
| VI. Tài liệu đi cùng thay đổi | Đạt |

## Hợp đồng

Dưới `/api/v1/stores/:storeId`. HappyShop gọi không kèm `/stores/:storeId`.

| Lệnh | Body | Quyền | Trả về |
| --- | --- | --- | --- |
| `POST /orders/:orderId/exception` | `{ "reason": "…" }` | Xử lý đơn ở chi nhánh | Trạng thái đơn như spec 028 |
| `GET /orders/:orderId/payments` | | Đọc đơn ở chi nhánh | `{ "data": { "payments": [Payment] } }` |
| `POST /payments/:paymentId/refunds` | `{ "reason": "…" }` | `refund.approve.global` | `{ "data": Refund }` |
| `POST /refunds/:refundId/complete` | `{ "reference": "…" }` | như trên | như trên |
| `POST /refunds/:refundId/cancel` | `{}` | như trên | như trên |

```json
{ "id": "7", "provider": "vnpay", "status": "completed", "amount": "150000.0000", "transactionId": "14422574",
  "createdAt": "…", "paidAt": "…",
  "refunds": [{ "id": "3", "paymentId": "7", "status": "pending", "amount": "150000.0000", "reason": "Hàng hỏng",
    "reference": null, "createdAt": "…", "completedAt": null }] }
```

| Lỗi | Khi nào |
| --- | --- |
| 404 `ORDER_NOT_FOUND`, `PAYMENT_NOT_FOUND`, `REFUND_NOT_FOUND` | Không có trong shop |
| 409 `ORDER_NOT_PAID` | Báo sự cố cho đơn chưa có tiền. Hãy hủy đơn |
| 409 `PAYMENT_NOT_REFUNDABLE` | Khoản chưa thu, hoặc đã hoàn hết |
| 409 `ORDER_ALREADY_HANDED_OVER` | Đơn đã bàn giao |
| 409 `REFUND_CLOSED` | Khoản hoàn đã hoàn tất bằng mã khác, hoặc đã bỏ |
| 409 `REFERENCE_USED` | Mã giao dịch đã dùng cho khoản hoàn khác trong shop |

## Lựa chọn

- **Hoàn xong thì hủy đơn luôn.** Ở P0 chỉ hoàn khi không giao, nên thêm một bước hủy chỉ tạo chỗ để quên.
- **Báo sự cố giữ nguyên `status`, chỉ đổi `fulfillment_status`.** Bỏ khoản hoàn rồi thì xác nhận hoặc báo sẵn sàng tiếp từ đúng chỗ cũ.
- **Hỏi VNPay sau khi trang thanh toán đã hết hạn 2 phút.** Lúc đó `91` và thất bại là câu trả lời cuối. "Chưa hoàn tất" được chờ thêm tới 45 phút.
- **Khoản thất bại vẫn nhận được tiền tới muộn.** Nếu VNPay đổi ý, tiền được ghi nhận và chủ shop hoàn lại. Không có đường nào làm mất tiền.
- **Worker riêng.** Chỉ tiến trình này và API đọc được khóa thanh toán.
- **`next_check_at` được đẩy lên trước khi hỏi.** Không giữ khóa cơ sở dữ liệu trong lúc chờ mạng, và hai worker không hỏi trùng.
