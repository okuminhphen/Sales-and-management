# Contract: API sản phẩm, tồn và danh sách công khai

Mọi câu trả lời là `{ data }` hoặc `{ error: { code, message, details?, requestId } }`. `details` là danh sách `{ path, code }`, `path` chỉ tới trường trong yêu cầu, ví dụ `["variants", 1, "sku"]`.
Tiền là chuỗi thập phân, id là chuỗi số.

## Quản trị, dưới `/api/v1/stores/:storeId`

Cần quyền `catalog.manage.global`, trừ nhập tồn cần `inventory.manage.branch`.

| Lệnh | Trả về |
| --- | --- |
| `GET /catalog/schema?categoryId=` | Hồ sơ của nhóm: loại hàng, trường bắt buộc, trường thêm, lựa chọn, đơn vị và giới hạn |
| `GET /catalog/products?status&categoryId&q&page&limit` | Danh sách gồm cả nháp. `q` tìm trong tên và SKU |
| `GET /catalog/products/:productId` | Sản phẩm đầy đủ |
| `POST /catalog/products` | 201, sản phẩm đầy đủ |
| `PUT /catalog/products/:productId` | Sản phẩm đầy đủ sau khi lưu |
| `POST /stock-adjustments` | `{ movementId, balanceAfter, replayed }` |

### Ghi sản phẩm

```json
{
  "name": "Áo linen", "slug": "ao-linen", "description": null, "categoryId": "12", "status": "active", "version": "3",
  "productKind": "apparel", "basePrice": "490000", "attributes": { "material": "linen" },
  "options": [{ "axis": "size", "values": ["M", "L"] }, { "axis": "color", "values": ["Kem"] }],
  "variants": [
    { "sku": "AO-M", "choices": { "size": "M", "color": "Kem" } },
    { "sku": "AO-L", "choices": { "size": "L", "color": "Kem" }, "priceOverride": "520000" }
  ]
}
```

- `version` chỉ có ở `PUT` và phải là phiên bản đã đọc. Đổi ảnh không làm đổi phiên bản, `PUT` không đổi ảnh.
- `slug` để trống thì lấy từ tên khi tạo, giữ nguyên khi sửa.
- `status` là `draft`, `active` hoặc `inactive`. Chỉ `active` đòi đủ thông tin. Nháp chưa có giá được lưu giá 0.
- Phần từ `productKind` trở xuống theo [hợp đồng loại hàng](../../011-storefront-contract/contracts/product-profiles.md).

### Đọc sản phẩm

Như trên, thêm `id`, `images`, `optionsLocked`, `retired`, và mỗi SKU có `id`, `stock: [{ branchId, onHand, reserved, available }]`. `retired` là các SKU đã ngừng bán. `options` không gồm giá trị chỉ còn ở SKU ngừng bán. `productKind` là `null` với sản phẩm của form cũ.

### Nhập và sửa tồn

`{ branchId, variantId, quantityDelta, reason }`, header `Idempotency-Key`. Gửi lại cùng khóa và cùng nội dung trả `replayed: true`.

## Công khai, dưới `/api/v1/shops/:slug`

| Lệnh | Trả về |
| --- | --- |
| `GET /products` | `{ page, limit, totalItems, items: [{ id, name, slug, productKind, categoryId, image, minPrice, maxPrice, inStock, specs }] }`. `specs` tối đa ba thông số `{ code, label, value }` |
| `GET /products/:productId?branchId=` | Thông số đã có đơn vị, bảng số đo, lựa chọn còn bán, SKU với giá và còn hàng |

[Spec 019](../../019-shop-by-sku/contracts/shop-api.md) thêm tìm theo tên, `GET /catalog/filters` và giỏ theo SKU.

Tham số danh sách: `id` (lặp lại, tối đa 12, trả theo đúng thứ tự), `categoryId` (gồm nhóm con), `branchId`, `minPrice`, `maxPrice`, `inStock=true`, `sort=newest|price_asc|price_desc`, `page`, `limit` tối đa 100, và các trường lọc của hồ sơ. Lặp một trường nghĩa là hoặc: `size=M&size=L`. `widthCm=180` nghĩa là rộng tối đa 180.
Khoảng giá và `inStock` tính trên các SKU khớp điều kiện. Shop tổng hợp chỉ nhận trường lọc khi có `categoryId`.
`choices` của SKU dùng mã của giá trị, tra nhãn trong `options`.

## Mã lỗi

| Mã | HTTP | Khi nào |
| --- | --- | --- |
| `INVALID_INPUT` | 400 | Dữ liệu sai, `details` nêu từng chỗ |
| `UNAUTHENTICATED`, `FORBIDDEN` | 401, 403 | Chưa đăng nhập, thiếu quyền |
| `CATEGORY_NOT_FOUND`, `PRODUCT_NOT_FOUND`, `PICKUP_BRANCH_NOT_FOUND`, `STOCK_TARGET_NOT_FOUND` | 404 | Không có trong shop này |
| `VERSION_CONFLICT` | 409 | Sản phẩm đã đổi từ lúc đọc |
| `SKU_TAKEN`, `SLUG_TAKEN` | 409 | Đã có trong shop |
| `OPTIONS_LOCKED` | 409 | Đổi bộ lựa chọn khi có SKU đã dùng |
| `ALREADY_PUBLISHED` | 409 | Đưa hàng đã mở bán về nháp |
| `INSUFFICIENT_STOCK`, `IDEMPOTENCY_CONFLICT` | 409 | Tồn không đủ, khóa đã dùng cho lệnh khác |
| `SERVICE_UNAVAILABLE` | 503 | Lỗi hệ thống |

## API cũ

`/product/create`, `/product/update`, `/product/read` và `/size/*` đã bỏ ở [spec 020](../../020-remove-sizes/contracts/stock-api.md). `/branch/create` và `/branch/update` nhận thêm `pickupEnabled`, `/branch/pickup/read` chỉ trả chi nhánh bật nhận hàng.
