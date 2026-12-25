# Spec: Catalog

Cập nhật: 2026-12-25 · Trạng thái: Đã triển khai · PRD: C-05…C-07, A-03, A-04
Code: `modules/catalog`, `infrastructure` (Cloudinary), web `ProductsPage`, `ProductDetails`, `ManageProducts`

## 1. Mục tiêu

Khách tìm đúng sản phẩm và size nhanh; quản trị duy trì sản phẩm, biến thể, danh mục, size,
ảnh và banner trang chủ.

## 2. Luật nghiệp vụ

- **BR-1** Sản phẩm có danh mục, giá gốc `DECIMAL`, mô tả, ảnh; bán theo **biến thể**
  (SKU theo các lựa chọn của loại hàng). Chỉ sản phẩm `active` có ít nhất một biến thể `active` mới bán được.
- **BR-2** Giá hiển thị và giá tính tiền luôn đọc từ DB; client không gửi giá.
- **BR-3** Ảnh upload qua multipart, kiểm tra MIME bằng magic bytes, lưu Cloudinary. Ảnh cũ
  chỉ bị xóa khi DB không còn tham chiếu (cleanup intent bền vững, worker đối soát).
- **BR-4** Mọi thay đổi sản phẩm ghi event `catalog.product.*` vào outbox trong cùng transaction
  để AI service cập nhật vector.
- **BR-5** Ghi (create/update/delete) cần `catalog.manage.global`. Đọc là công khai.
- **BR-6** Tồn kho theo chi nhánh của sản phẩm: `GET /product/:productId/availability`.
- **BR-7** Shop mới có sẵn danh mục của giải pháp ([T10](../../specs/012-store-create/spec.md)). Mỗi danh mục gắn một hồ sơ hàng.
  Danh mục con theo hồ sơ của danh mục cha, danh mục gốc tự thêm theo giải pháp của shop. Đổi tên hoặc đổi cha
  không đổi hồ sơ.
- **BR-8** Khu quản trị lưu cả sản phẩm một lần theo hồ sơ hàng: thông tin, lựa chọn và SKU ([hợp đồng](../../specs/016-product-options/contracts/product-api.md)).
  Lưu nháp được khi còn thiếu, đăng bán thì phải đủ. Phiên bản cũ bị từ chối thay vì ghi đè.
- **BR-10** Khách tìm, lọc và chia trang ở máy chủ. Bộ lọc lấy từ hàng đang bán. Tìm tên không phân biệt hoa thường và dấu
  ([hợp đồng](../../specs/019-shop-by-sku/contracts/shop-api.md)).
- **BR-9** Sửa tồn cần chi nhánh, số lượng và lý do. Nhân viên bán hàng không sửa được tồn.

## 3. API

Khách: `GET /products`, `/products/:productId`, `/catalog/filters`.
Đọc kiểu cũ, bỏ ở T13c: `GET /product/read`, `/product/:productId`, `/product/:productId/variants`,
`/product-by-category/read`, `/category/read`, `/size/read`, `/banner/read`, `/banner/read/active`.
Ghi: `POST /product/create`, `PUT /product/update/:id`, `DELETE /product/delete`,
`POST|PUT|DELETE /product/:productId/variants[/:variantId]`, `PUT|DELETE /product/:productId/images`,
`/category/*`, `/size/*`, `/banner/*`. Chi tiết: [endpoints](../api/endpoints.md).

## 4. UI

Listing có search/filter/sort/pagination và giữ state trên URL; chi tiết có gallery, chọn SKU, thông số, bảng số đo,
số lượng, đánh giá, sản phẩm tương tự; mọi màn hình có loading/empty/error.

Khu quản trị: form dựng từ hồ sơ của loại hàng, SKU tự lập từ lựa chọn, sửa tồn ngay tại dòng SKU. Nội dung chưa lưu được giữ trong tab
([spec 018](../../specs/018-product-form/spec.md)).

## 5. Tiêu chí chấp nhận

- Given biến thể `inactive`, when khách thêm vào giỏ, then bị từ chối.
- Given file `.jpg` nhưng nội dung là PDF, when upload, then 400.
- Given cập nhật tên sản phẩm, then có đúng một event outbox `catalog.product.updated`.

## 6. Câu hỏi mở

- Đặt tên endpoint theo REST (`POST /products`, `PATCH /products/:id`) ở phiên bản API sau.
