# Contract: áp phương án và mở lại phiên

Bổ sung cho [hợp đồng của trợ lý](../../024-store-assistant/contracts/store-assistant-http.md), cùng quyền và dạng lỗi.

| Lệnh | Nhận | Trả |
| --- | --- | --- |
| `GET /stores/:storeId/design-sessions` | | `DesignSession` đang mở gần nhất của chủ shop, hoặc `null` |
| `POST …/:sessionId/apply` | `{ expectedVersion, candidateId }`, có `Idempotency-Key` | `{ storeId, draftRevisionId, version }` |

- `apply` ghi bản nháp mới có `source` là `agent` trong lịch sử và chuyển phiên sang `applied`. Gọi lại cùng khóa trả kết quả cũ.
- Lỗi thêm của `apply`: 409 `STALE_DRAFT` khi nháp khác `expectedVersion` hoặc đã đổi từ lúc mở phiên, 400 `INVALID_INPUT` với `code: not_in_shop` khi phương án trỏ tới nhóm hoặc sản phẩm không còn trong shop.
- `GET /stores/:storeId/storefront/revisions/:id/preview` trả thêm `industryCode`.
