# Data Model: Sự kiện và worker biết rõ shop

Không đổi schema. Bảng `outbox_events` có `store_id` bắt buộc và khóa ngoại tới `stores` từ
[migration 0008](../../apps/api/src/database/v2/migrations/0008-store-scope.ts).

| Nhóm `event_type` | Ai xử lý | Gửi ra ngoài |
| --- | --- | --- |
| `catalog.product.upserted`, `catalog.product.deleted` | Outbox publisher | Có, tới `ai.catalog-indexer` |
| `commerce.order.*` | Chưa có. Nằm lại với `attempts = 0` | Chưa |
| `store.created` | Chưa có | Chưa |
| `catalog.*.media_*` | Worker dọn ảnh | Không |

`event_id` duy nhất trên mọi shop và dùng để chống xử lý trùng.
