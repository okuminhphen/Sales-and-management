# Data Model: Sản phẩm có lựa chọn theo ngành

Schema revision 10: 58 bảng, 168 quan hệ. Định nghĩa đầy đủ nằm trong [DBML](../../docs/database-v2/target-schema.dbml).

## Bảng mới

| Bảng | Khóa chính | Duy nhất | Khóa ngoại ngoài `stores` |
| --- | --- | --- | --- |
| `product_options` | `(store_id, id)` | `(store_id, product_id, code)` | sản phẩm |
| `product_option_values` | `(store_id, id)` | `(store_id, product_id, option_id, code)` | lựa chọn của cùng sản phẩm |
| `variant_values` | `(store_id, product_id, variant_id, option_id)` | | SKU của cùng sản phẩm, giá trị của cùng sản phẩm và lựa chọn |

`code` của giá trị là chữ thường hoặc con số, dùng để so. `label` là chữ khách đọc, có đơn vị. `numeric_value` có với giá trị số.

## Cột mới

| Bảng | Cột | Ghi chú |
| --- | --- | --- |
| `products` | `product_kind` | Trống khi tạo bằng form cũ |
| `products` | `attributes` | JSONB, kiểm theo hồ sơ |
| `products` | `version` | Tăng ở mọi lần đổi nội dung form, trừ ảnh |
| `product_variants` | `option_key` | `optionId=valueId` nối bằng dấu gạch đứng, theo thứ tự số của lựa chọn, hoặc `default`. Duy nhất trong sản phẩm |
| `product_variants` | `price_override` | Trống thì lấy giá sản phẩm, có thì phải dương |
| `order_items` | `options_snapshot` | `[{ code, label, value }]`, thay `size_name_snapshot` |
| `branches` | `pickup_enabled` | Khách nhận hàng được ở đây |

`product_variants.size_id` cho phép trống và chỉ form cũ ghi.

## Chuyển dữ liệu cũ

1. Mỗi sản phẩm có SKU nhận một lựa chọn `size`, nhãn “Cỡ”. Mỗi cỡ thành một giá trị.
2. SKU trỏ tới giá trị tương ứng và nhận `option_key`.
3. Dòng đơn chuyển tên cỡ vào `options_snapshot`.
4. Mọi chi nhánh hiện có bật nhận hàng.
