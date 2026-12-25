# Contract: trang công khai của một shop

`GET /api/v1/shops/:slug`

```json
{ "data": { "storeId": "7", "slug": "may-wear", "name": "Mây", "page": { "schemaVersion": 2, "palette": "rose", "...": "..." } } }
```

- `page` theo [hợp đồng phiên bản 2](../../011-storefront-contract/contracts/storefront-config.md). `null` với HappyShop khi chưa xuất bản trang riêng.
- Bản lưu theo phiên bản 1 được đổi bằng `presetConfig`. Bản không còn đọc được thì dùng bố cục mặc định của ngành, và ghi lỗi để vận hành biết.
- Không có trường nào của bản nháp.

`GET /products` nhận thêm `id`, lặp lại được, tối đa 12. Chỉ trả hàng đang bán trong số đó. Mỗi dòng có thêm `specs`, tối đa ba thông số dạng `{ code, label, value }`.
