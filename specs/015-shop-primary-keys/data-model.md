# Data Model: Mỗi bản ghi của shop được nhận diện cùng với shop

Schema revision 9. Không đổi bảng, cột, quan hệ hay dữ liệu: 55 bảng, 161 quan hệ. Số index giảm hai.
Định nghĩa đầy đủ nằm trong [DBML](../../docs/database-v2/target-schema.dbml).

| Nhóm | Revision 8 | Revision 9 |
| --- | --- | --- |
| 42 bảng có `id` riêng | Khóa chính `(id)`, unique `uq_<bảng>_store` `(store_id, id)` | Khóa chính `(store_id, id)`, unique `uq_<bảng>_id` `(id)` |
| `voucher_branches` | Khóa chính `(voucher_id, branch_id)`, index `(store_id)` | Khóa chính `(store_id, voucher_id, branch_id)` |
| `conversation_read_states` | Khóa chính `(conversation_id, account_id)`, index `(store_id)` | Khóa chính `(store_id, conversation_id, account_id)` |
| `storefronts` | Khóa chính `(store_id)` | Giữ nguyên |
| `account_roles` | Khóa chính `(id)`, unique `(store_id, id)` | Giữ nguyên |

Hai bảng `store_commands` và `storefront_revisions` từng đặt tên unique là `uq_store_command_id` và `uq_revision_store`. Nay theo cùng quy tắc tên.

Bảng dùng chung của nền tảng (`accounts`, `roles`, `stores`, `sizes`, `industry_profiles`…) không có `store_id` nên không đổi.
