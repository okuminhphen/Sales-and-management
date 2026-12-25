# Contract: trang mua hàng theo SKU

Bổ sung cho [hợp đồng sản phẩm](../../016-product-options/contracts/product-api.md), dưới `/api/v1/shops/:slug`. HappyShop dùng cùng đường dẫn không có `/shops/:slug`.

## Sản phẩm

| Lệnh | Trả về |
| --- | --- |
| `GET /products` | Thêm `q`, `sort=name_asc` và `productKind` (một mã loại hàng, ví dụ `phone`) |
| `GET /products/:productId?branchId=` | Chi tiết. Đổi từ địa chỉ theo `slug` sang `id`, vì giỏ, đơn, yêu thích và gợi ý đều giữ `id` |
| `GET /catalog/filters?categoryId=` | Bộ lọc của nhóm đang xem, lấy từ hàng đang bán |

`kind` của chi tiết là `{ code, label, comparable, selfTransport }`. `selfTransport` nghĩa là khách tự bố trí vận chuyển. Thông số không khai thì không có trong `specs`, khác với `0 tháng`.

`q` tối đa 100 ký tự. Mọi từ phải có trong tên, không phân biệt thứ tự, hoa thường và dấu.

```json
{
  "categories": [{ "id": "12", "count": 8 }],
  "minPrice": "490000.0000", "maxPrice": "9490000.0000",
  "filters": [
    { "code": "material", "label": "Chất liệu", "how": "match", "values": [{ "code": "linen", "label": "Linen" }] },
    { "code": "widthCm", "label": "Rộng", "how": "atMost", "unit": "cm", "min": 80, "max": 240 }
  ]
}
```

- `categories` là số sản phẩm đang bán nằm trực tiếp trong từng nhóm của cả shop. Nhóm cha cộng nhóm con ở web.
- `minPrice` và `maxPrice` là `null` khi nhóm chưa có hàng.
- `code` của giá trị dùng thẳng làm tham số của `GET /products`. Mỗi bộ lọc trả tối đa 50 giá trị phổ biến nhất.
- Shop tổng hợp chưa chọn nhóm nhận `filters: []`.

## Giỏ và đơn

| Lệnh | Thay đổi |
| --- | --- |
| `POST /cart/add` | Nhận `{ productVariantId, quantity }`. Bỏ cặp `id` và `sizeId` |
| `GET /cart/read/:userId` | `size` đổi thành `choices` |
| `GET /order/*` | `productSize` của dòng hàng đổi thành `choices` |

`choices` là `[{ "code": "size", "label": "Cỡ", "value": "M" }]`, rỗng với hàng một phiên bản. Đơn giữ lựa chọn lúc đặt.
