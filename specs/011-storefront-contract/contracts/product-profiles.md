# Hợp đồng: thông tin sản phẩm theo loại hàng

Mẫu dùng chung: [catalog-product.v1.json](../../../contracts/catalog-product.v1.json). T12 đưa phần này vào `POST /stores/:storeId/products`.

```json
{
  "productKind": "phone",
  "basePrice": "8490000",
  "attributes": { "brand": "Volt", "model": "One", "ramGb": 8, "warrantyMonths": 12 },
  "options": [{ "axis": "storageGb", "values": [128, 256] }],
  "variants": [
    { "sku": "VOLT-ONE-128", "choices": { "storageGb": 128 } },
    { "sku": "VOLT-ONE-256", "choices": { "storageGb": 256 }, "priceOverride": "9490000" }
  ]
}
```

## Loại hàng

| Hồ sơ | Loại | Bắt buộc khi mở bán | Tùy chọn | Lựa chọn tạo SKU |
| --- | --- | --- | --- | --- |
| `fashion` | `apparel` Quần áo | `material` | `sizeGuide` | `size`, `color` |
| | `shoe` Giày dép | `material` | `sizeGuide` | `shoeSize`, `color` |
| | `bag` Túi xách | `material` | `widthCm`, `depthCm`, `heightCm` | `color` |
| | `fashion_accessory` Phụ kiện thời trang | | `material` | `size`, `color` |
| `electronics` | `phone` Điện thoại, `tablet` Máy tính bảng, `laptop` Laptop | `brand`, `model` | `ramGb`, `screenInch`, `warrantyMonths` | `storageGb`, `color` |
| | `watch` Đồng hồ | `brand`, `model` | `warrantyMonths` | `caseMm`, `color` |
| | `headphone` Tai nghe | `brand`, `model` | `warrantyMonths` | `color` |
| | `tech_accessory` Phụ kiện điện tử | `brand` | `model`, `warrantyMonths` | `color` |
| `furniture` | `sofa` Sofa, `table` Bàn, `chair` Ghế, `bed` Giường, `cabinet` Tủ kệ | `room`, `material`, `widthCm`, `depthCm`, `heightCm` | `assemblyNote` | `finish`, `color` |
| `general` | `packaged` Hàng đóng gói | Ít nhất một lựa chọn | `brand` | `weightG`, `volumeMl`, `pieceCount` |
| | `household` Đồ gia dụng | | `brand`, `material`, `warrantyMonths` | `size`, `color` |
| | `other` Hàng khác | | | `style` |

## Kiểu và giới hạn

| Thông tin | Kiểu | Giới hạn | Lọc |
| --- | --- | --- | --- |
| `material`, `room` | Mã trong danh sách | Danh sách `material` riêng cho từng hồ sơ | Khớp |
| `brand` · `model` | Chữ | 1–60 ký tự | `brand` khớp |
| `ramGb` · `storageGb` | Số nguyên GB | 1–1.024 · 1–65.536 | Khớp |
| `screenInch` | Số, bước 0,1 | 1–100 | |
| `warrantyMonths` | Số nguyên tháng | 0–240 | |
| `widthCm` · `depthCm`, `heightCm` | Số, tối đa hai chữ số thập phân | 0,01–2.000 | `widthCm` theo mức tối đa |
| `assemblyNote` | Chữ | 1–300 ký tự | |
| `sizeGuide` | 1–30 dòng `{size, chestCm?, waistCm?, hipCm?, lengthCm?, footLengthCm?}` | Số đo 0,1–1.000 cm, bước 0,1. Mỗi dòng có ít nhất một số đo, không trùng cỡ | |
| `size` · `color`, `finish` · `style` | Chữ | 1–20 · 1–40 · 1–60 ký tự | Trừ `style` |
| `shoeSize` | Số, bước 0,5, cỡ EU | 15–55 | Khớp |
| `caseMm` | Số, bước 0,5 | 10–80 | Khớp |
| `weightG`, `volumeMl` · `pieceCount` | Số nguyên | 1–1.000.000 · 1–10.000 | Khớp |

## Quy tắc

- `draft` cho thiếu thông tin bắt buộc, giá, lựa chọn và SKU. `sell` yêu cầu đủ, giá gốc lớn hơn 0 và ít nhất một SKU.
- `attributes`, `options` và `variants` luôn có mặt, có thể rỗng khi là nháp.
- Giá là chuỗi thập phân. `priceOverride` nếu có phải lớn hơn 0. Giá bán là `priceOverride`, không có thì `basePrice`.
- Không khai báo lựa chọn thì có đúng một SKU với `choices` rỗng.
- Mỗi loại khai báo tối đa 3 lựa chọn, mỗi sản phẩm tối đa 100 SKU. Chữ được chuẩn hóa khoảng trắng và so sánh không phân biệt hoa thường.
- `choices` được trả về theo cách viết đã khai báo trong `options`.
- Trường ngoài bảng bị từ chối, gồm cả `condition`. Bản đầu chỉ bán hàng mới.

Thiếu, sai kiểu hoặc vượt giới hạn thì lỗi nằm ở đúng ô đó. Mọi ô sai được báo trong một lần. Quy tắc giữa nhiều ô có mã riêng và chạy sau khi từng ô đã đúng.

| Mã | Vị trí |
| --- | --- |
| `duplicate_axis`, `duplicate_value` | `options[i].axis`, `options[i].values[j]` |
| `choice_mismatch`: thiếu hoặc thừa lựa chọn | `variants[i].choices` |
| `unknown_value`: lựa chọn hoặc giá trị chưa khai báo | `variants[i].choices.<lựa chọn>` |
| `duplicate_choice`, `duplicate_sku` | `variants[i].choices`, `variants[i].sku` |
| `single_variant_only` | `variants` |
| `duplicate_size`, `measure_required` | `attributes.sizeGuide[i].size`, `attributes.sizeGuide[i]` |

SKU chỉ được kiểm trùng trong cùng sản phẩm. Trùng trong cả shop do database chặn.
