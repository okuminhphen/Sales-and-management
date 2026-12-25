# Data Model: Mỗi câu truy vấn nêu shop của dữ liệu

Schema revision 11. Bảng, cột, quan hệ và dữ liệu giữ nguyên: 58 bảng, 168 quan hệ. Định nghĩa đầy đủ nằm trong [DBML](../../docs/database-v2/target-schema.dbml).

| | Revision 10 | Revision 11 |
| --- | --- | --- |
| 42 bảng có `id` riêng | Khóa chính `(store_id, id)` và unique `uq_<bảng>_id` `(id)` | Chỉ còn khóa chính `(store_id, id)` |
| `account_roles` | Khóa chính `(id)`, unique `(store_id, id)` | Giữ nguyên |
| `idx_outbox_events_dispatch` | `(published_at, locked_at, id)` | `(event_type, id)`, chỉ gồm dòng có `published_at` trống |

Mỗi bảng vẫn cấp `id` từ một bộ đếm chung, nên hai shop không nhận cùng một số. Từ revision 11 database không còn tự chặn việc chèn tay một số trùng ở shop khác.

Các mã phải duy nhất trên mọi shop giữ nguyên: `payments.merchant_reference`, `outbox_events.event_id` và mã yêu cầu gửi hãng vận chuyển.
