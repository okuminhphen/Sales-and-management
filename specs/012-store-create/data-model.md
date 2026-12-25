# Data Model: Tạo shop có sẵn danh mục theo ngành

Schema revision 7: 55 bảng, 161 quan hệ (thêm 1). Định nghĩa đầy đủ nằm trong [DBML](../../docs/database-v2/target-schema.dbml).

| Cột | Revision 6 | Revision 7 |
| --- | --- | --- |
| `categories.catalog_profile_id` | Chưa có | `BIGINT NOT NULL`, trỏ `industry_profiles.id`, `RESTRICT` |
| `industry_profiles.manifest` | `categories: ["Giày dép"]` | `categories: [{"name": "Giày dép", "profile": "fashion"}]` |

Dữ liệu có sẵn: danh mục cũ nhận biểu mẫu của giải pháp mà shop đang dùng. HappyShop là `fashion`.

Database chỉ kiểm biểu mẫu có tồn tại. Danh mục ban đầu và danh mục tự thêm luôn nhận biểu mẫu trong tập mà giải pháp cho phép, test đối chiếu với
[khai báo loại hàng](../../apps/api/src/modules/catalog/application/product-profiles.ts). Chủ shop chưa tự chọn biểu mẫu khác (T18).

| Giải pháp | Danh mục ban đầu và biểu mẫu |
| --- | --- |
| Thời trang | Quần áo, Túi xách, Giày dép: `fashion` |
| Điện tử | Điện thoại, Đồng hồ: `electronics` |
| Nội thất | Sofa, Bàn ghế: `furniture` |
| Tổng hợp | Giày dép, Quần áo: `fashion`. Điện tử: `electronics`. Tạp hóa: `general`. Nội thất: `furniture` |
