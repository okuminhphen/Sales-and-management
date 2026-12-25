# Spec: Catalog

Cập nhật: 2026-12-17 · Trạng thái: Đã triển khai · PRD: C-05…C-07, A-03, A-04
Code: `modules/catalog`, `infrastructure` (Cloudinary), web `ProductsPage`, `ProductDetails`, `ManageProducts`

## 1. Mục tiêu

Khách tìm đúng sản phẩm và size nhanh; quản trị duy trì sản phẩm, biến thể, danh mục, size,
ảnh và banner trang chủ.

## 2. Luật nghiệp vụ

- **BR-1** Sản phẩm có danh mục, giá gốc `DECIMAL`, mô tả, ảnh; bán theo **biến thể**
  (product + size, có SKU). Chỉ sản phẩm `active` có ít nhất một biến thể `active` mới bán được.
- **BR-2** Giá hiển thị và giá tính tiền luôn đọc từ DB; client không gửi giá.
- **BR-3** Ảnh upload qua multipart, kiểm tra MIME bằng magic bytes, lưu Cloudinary. Ảnh cũ
  chỉ bị xóa khi DB không còn tham chiếu (cleanup intent bền vững, worker đối soát).
- **BR-4** Mọi thay đổi sản phẩm ghi event `catalog.product.*` vào outbox trong cùng transaction
  để AI service cập nhật vector.
- **BR-5** Ghi (create/update/delete) cần `catalog.manage.global`. Đọc là công khai.
- **BR-6** Tồn kho theo chi nhánh của sản phẩm: `GET /product/:productId/availability`.
- **BR-7** Shop mới có sẵn danh mục của giải pháp ([T10](../../specs/012-store-create/spec.md)). Mỗi danh mục gắn một hồ sơ hàng.
  Danh mục con theo hồ sơ của danh mục cha, danh mục gốc tự thêm theo giải pháp của shop. Đổi tên hoặc đổi cha
  không đổi hồ sơ. API chưa trả hồ sơ cho tới T12.

## 3. API

Đọc: `GET /product/read`, `/product/:productId`, `/product/:productId/variants`,
`/product-by-category/read`, `/category/read`, `/size/read`, `/banner/read`, `/banner/read/active`.
Ghi: `POST /product/create`, `PUT /product/update/:id`, `DELETE /product/delete`,
`POST|PUT|DELETE /product/:productId/variants[/:variantId]`, `PUT|DELETE /product/:productId/images`,
`/category/*`, `/size/*`, `/banner/*`. Chi tiết: [endpoints](../api/endpoints.md).

## 4. UI

Listing có search/filter/sort/pagination và giữ state trên URL; chi tiết có gallery, chọn size,
số lượng, đánh giá, sản phẩm tương tự; mọi màn hình có loading/empty/error.

## 5. Tiêu chí chấp nhận

- Given biến thể `inactive`, when khách thêm vào giỏ, then bị từ chối.
- Given file `.jpg` nhưng nội dung là PDF, when upload, then 400.
- Given cập nhật tên sản phẩm, then có đúng một event outbox `catalog.product.updated`.

## 6. Câu hỏi mở

- Đặt tên endpoint theo REST (`POST /products`, `PATCH /products/:id`) ở phiên bản API sau.
