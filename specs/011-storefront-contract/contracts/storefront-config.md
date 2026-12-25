# Hợp đồng: cấu hình trang phiên bản 2

Mẫu dùng chung: [storefront-config.v2.json](../../../contracts/storefront-config.v2.json). T14 đưa phần này vào `PUT /stores/:storeId/storefront/draft`.
Giải pháp của shop do server truyền vào khi kiểm, không nằm trong cấu hình.

```json
{
  "schemaVersion": 2,
  "palette": "cream",
  "fontPair": "book",
  "home": [
    { "type": "hero", "style": "plain", "title": "Vừa vặn từng mét vuông" },
    { "type": "finder", "title": "Nhà bạn còn bao nhiêu chỗ?", "field": "widthCm" },
    { "type": "products", "title": "Có sẵn hôm nay", "source": "available", "limit": 8 }
  ],
  "listing": { "layout": "wide", "facets": ["widthCm", "room", "material"] },
  "detail": { "layout": "specsFirst" }
}
```

| Trường | Giá trị |
| --- | --- |
| `palette` | `rose`, `blue`, `cream`, `green` |
| `fontPair` | `clean` gọn, `book` có chân |
| `home` | 1–8 khối. `hero`, `search`, `compare` và `pickup` mỗi loại tối đa một |
| `listing.layout` | `portrait` ảnh 4:5, `square`, `wide` ảnh 16:9, `rows` từng dòng kèm thông số |
| `listing.facets` | Thông tin lọc được của ngành, theo thứ tự hiện, không trùng. Shop tổng hợp chỉ hiện phần thuộc nhóm đang xem. Lọc theo giá và còn hàng luôn có, không cần khai |
| `detail.layout` | `galleryFirst` ảnh trước, `specsFirst` thông số trước |

## Khối

| `type` | Trường ngoài `type` | Dùng để |
| --- | --- | --- |
| `hero` | `style` `photo` hoặc `plain`, `title`, `text?`, `imageAssetId?`, `action?` | Phần mở đầu. `photo` thiếu ảnh thì dùng ảnh sản phẩm đầu |
| `search` | `title` | Ô tìm kiếm |
| `categories` | `title`, `style` `tiles` hoặc `chips`, `categoryIds?` 1–12 | Lối vào nhóm hàng. Không chọn thì hiện mọi nhóm |
| `products` | `title`, `source`: `newest` hoặc `available` kèm `limit`, `category` kèm `categoryId` và `limit`, `picked` kèm `productIds` 1–12 | Lưới hàng. `limit` là 4, 8 hoặc 12 |
| `finder` | `title`, `field`, `categoryId?` | Tìm theo cỡ, bề ngang, hãng. Shop tổng hợp bắt buộc có `categoryId`, vì danh sách chung không lọc theo thuộc tính |
| `compare` | `title`, `productKind` | So sánh hai máy cùng loại. Chỉ có ở điện tử và tổng hợp |
| `story` | `title`, `text`, `imageAssetId?` | Giới thiệu shop |
| `pickup` | `title` | Điểm nhận hàng, dữ liệu lấy từ chi nhánh |

- `title` 2–100 ký tự, một dòng, luôn bắt buộc. `hero.text` tối đa 200. `story.text` tối đa 600, được xuống dòng. Không nhận `<`, `>` và ký tự điều khiển.
- `action` là `{label, to}` với `to` là `products`, `category` kèm `categoryId`, hoặc `product` kèm `productId`. Không có chỗ nhập địa chỉ web. `label` 2–40 ký tự.
- Mã danh mục, sản phẩm và ảnh là chuỗi số. Lệnh lưu ở T14 phải kiểm mã thuộc đúng shop.
- Giỏ, đăng nhập, giá, tồn, chọn SKU và lưu ý tự nhận do hệ thống thêm, không tắt được.

## Bố cục dựng sẵn và chuyển từ phiên bản 1

Mỗi giải pháp có ba bố cục, trùng tên với `layout` của phiên bản 1. Chuyển phiên bản là lấy bố cục đó, đặt `headline` vào tiêu đề của `hero` và giữ `palette`.
`presetConfig` làm cả hai việc: dựng trang cho shop mới và chuyển nháp cũ. Mọi trang bắt đầu bằng `hero`, bảng ghi các khối tiếp theo.

| Giải pháp | `hero` | `categories` | `list` |
| --- | --- | --- | --- |
| Thời trang | Ảnh lớn, hàng mới, nhóm | Nhóm, hàng có sẵn | Tìm theo cỡ, hàng có sẵn |
| Điện tử | Ảnh lớn, hàng mới, so sánh | Tìm kiếm, nhóm, hãng | Tìm kiếm, so sánh, hàng có sẵn |
| Nội thất | Ảnh lớn, tìm theo phòng, hàng mới | Nhóm, hàng có sẵn | Tìm theo bề ngang, hàng có sẵn, điểm nhận |
| Tổng hợp | Ảnh lớn, hàng mới, nhóm | Tìm kiếm, nhóm, hàng có sẵn | Tìm kiếm, hàng có sẵn, nhóm |
