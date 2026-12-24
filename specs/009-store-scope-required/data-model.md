# Data Model: Lệnh ghi nào cũng phải nêu shop

Schema revision 6. Số bảng và số quan hệ giữ nguyên: 55 bảng, 160 quan hệ. Định nghĩa đầy đủ nằm trong [DBML](../../docs/database-v2/target-schema.dbml).

| Cột | Revision 5 | Revision 6 |
| --- | --- | --- |
| `store_id` của 42 bảng bán hàng | `NOT NULL`, mặc định là ID của `happyshop` | `NOT NULL`, không có mặc định |
| `account_roles.store_id` | Được để trống cho quyền toàn nền tảng | Không đổi |

Khóa duy nhất và khóa ngoại ghép theo shop của [migration 0008](../../apps/api/src/database/v2/migrations/0008-store-scope.ts) không đổi.
