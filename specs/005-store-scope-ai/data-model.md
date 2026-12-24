# Data Model: AI chỉ dùng dữ liệu của một shop

Không đổi schema PostgreSQL.

## Điểm trong Qdrant (`catalog_products_v1`)

| Trường | Kiểu | Ghi chú |
| --- | --- | --- |
| `id` | số nguyên | Mã sản phẩm, duy nhất trên mọi shop |
| `store_id` | chuỗi, có payload index loại tenant | Mới. Bắt buộc để điểm được tìm thấy |
| `product_id` | số nguyên | Giữ nguyên |
| `category` | chuỗi | Giữ nguyên |

## Hàng đợi RabbitMQ

| Hàng đợi | Dùng cho |
| --- | --- |
| `ai.catalog-indexer` | Thông báo `catalog.product.*`. Khai báo giữ nguyên |
| `ai.catalog-indexer.quarantine` | Mới, durable. Nội dung gốc và header `x-quarantine-reason` |
