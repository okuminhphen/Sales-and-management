# Contract: lựa chọn của SKU trong kho và giỏ

`choices` là `[{ "code": "size", "label": "Cỡ", "value": "M" }]`, rỗng với hàng một phiên bản, giống [giỏ và đơn](../../019-shop-by-sku/contracts/shop-api.md).

| Lệnh | Thay đổi |
| --- | --- |
| `GET /inventory/:branchId` | `sizes` đổi thành `variants: [{ productVariantId, choices, price, stock, reserved, available }]`. `price` của SKU thay cho giá chung của sản phẩm |
| `POST /stock-requests`, `PUT /stock-requests/:id` | `items[].productSizeId` đổi thành `items[].productVariantId` |
| `GET /stock-requests/my/:branchId`, `GET /admin/stock-requests/pending`, `GET /transfer-receipts`, `GET /transfer-receipts/:id` | Dòng hàng là `{ id, productVariantId, product: { id, name }, choices, quantity, note, … }`. Bỏ `productSize` |
| `PUT /cart/update` | `cartProductSizeId` đổi thành `cartItemId` |

## Đã bỏ

| Lệnh cũ | Thay bằng |
| --- | --- |
| `/size/*` | Lựa chọn khai báo ngay trên sản phẩm |
| `POST /product/create`, `PUT /product/update/:id`, `/product/:productId/variants` | `POST` và `PUT /catalog/products` |
| `DELETE /product/delete` | Lưu sản phẩm với `status: "inactive"` |
| `GET /product/read`, `/product-by-category/read`, `/product/:productId` | `GET /products`, `/products/:productId` |
