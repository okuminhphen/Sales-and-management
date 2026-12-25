# Data Model: Danh sách đơn và sản phẩm mở nhanh ở shop lớn

Schema revision 8. Không đổi bảng, cột, quan hệ hay dữ liệu: 55 bảng, 161 quan hệ. Mỗi index mới thay một index cũ nên số index giữ nguyên.
Định nghĩa đầy đủ nằm trong [DBML](../../docs/database-v2/target-schema.dbml).

| Danh sách | Index ở revision 7 | Index ở revision 8 |
| --- | --- | --- |
| Đơn của cả shop | `idx_orders_status_created` (status, created_at) | `idx_orders_store_placed` (store_id, placed_at, id) |
| Đơn của một chi nhánh | `idx_orders_branch_status_created` (fulfillment_branch_id, status, created_at) | `idx_orders_branch_placed` (store_id, fulfillment_branch_id, placed_at, id) |
| Đơn của một khách | `idx_orders_customer_created` (customer_id, created_at) | `idx_orders_customer_placed` (store_id, customer_id, placed_at, id) |
| Sản phẩm đang bán | `idx_products_status_created` (status, created_at) | `idx_products_store_status_created` (store_id, status, created_at, id) |
