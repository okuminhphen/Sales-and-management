# Spec · Danh mục, thuộc tính và biến thể theo ngành

Cập nhật 2026-12-25 · Hợp đồng dữ liệu đã chốt, API và form chưa làm · PL-03, PL-15 · Module `industry-catalog` · [Bốn giải pháp](../templates.md)

## Mục tiêu

Chủ shop đăng được hàng đơn giản hoặc hàng nhiều lựa chọn. Một SKU là một tổ hợp có thể bán và theo dõi tồn. Trường mô tả chung dùng để tìm và so sánh. Thay đổi cách trình bày không sinh lại sản phẩm.

## Quy tắc và biểu mẫu

Chủ dự án chốt ngày 2026-12-25: 18 loại hàng, chỉ bán hàng mới. Danh sách đủ trường, kiểu và giới hạn nằm ở [hợp đồng](../../../specs/011-storefront-contract/contracts/product-profiles.md).

| Hồ sơ | Loại hàng | Bắt buộc khi mở bán | Lựa chọn tạo SKU | Ví dụ |
| --- | --- | --- | --- | --- |
| `fashion` | Quần áo, giày dép, túi xách, phụ kiện thời trang | Chất liệu, trừ phụ kiện | Cỡ hoặc cỡ giày EU, màu | Áo M kem, M đen là hai SKU, một túi đơn sắc chỉ có một SKU |
| `electronics` | Điện thoại, máy tính bảng, laptop, đồng hồ, tai nghe, phụ kiện điện tử | Thương hiệu, mẫu máy. Phụ kiện chỉ cần thương hiệu | Dung lượng hoặc cỡ mặt đồng hồ, màu | Điện thoại 8 GB RAM, 128 hoặc 256 GB. Máy khác RAM là sản phẩm khác |
| `furniture` | Sofa, bàn, ghế, giường, tủ kệ | Phòng, chất liệu, rộng, sâu, cao theo cm | Hoàn thiện, màu | Sofa 180 cm, chân sồi, vải kem |
| `general` | Hàng đóng gói, đồ gia dụng, hàng khác | Hàng đóng gói cần khối lượng, thể tích hoặc số cái | Khối lượng g, thể tích ml, số cái. Cỡ, màu. Phân loại | Cà phê 250 g, lốc 6 chai 500 ml, sổ bìa cứng |

- **BR-1** Giải pháp shop xác định khung trang và tập hồ sơ được phép. Danh mục chọn `catalog_profile_id`, từng sản phẩm chọn `product_kind` tương thích. Hồ sơ phiên bản cố định khai báo loại, đơn vị, giới hạn, trường lọc và mẫu tương thích, hiện nằm trong [product-profiles.ts](../../../apps/api/src/modules/catalog/application/product-profiles.ts). Nháp cho phép thiếu thuộc tính bắt buộc. Khi bật bán, kiểm số đo dương tối đa hai chữ số thập phân, RAM và dung lượng là số nguyên dương, bảo hành là tháng nguyên ≥ 0. Không nhận cột ngoài hồ sơ hoặc nhập đơn vị lẫn số. Chuỗi phân loại dùng mã ổn định kèm nhãn tiếng Việt.
- **BR-2** Mỗi sản phẩm thuộc một danh mục cùng shop. Tối đa ba trục và 100 SKU trên sản phẩm trong pilot. Từng SKU chọn đúng một giá trị cho mỗi trục khai báo. Không tự tạo toàn bộ tích Descartes. Không có trục thì đúng một SKU `default`. Khóa tổ hợp do server chuẩn hóa, không dựa vào thứ tự JSON hay tên hiển thị. SKU duy nhất trong shop, trùng tổ hợp trả 409.
- **BR-3** Giá hiệu lực bằng `price_override ?? base_price`. Giá bán phải dương trước ưu đãi. Tồn khả dụng bằng stock trừ tổng giữ đang active theo chi nhánh và SKU. Khóa trục, ý nghĩa giá trị và tổ hợp đã phát sinh giao dịch. Ngừng bán SKU cũ và tạo SKU mới khi cần đổi ý nghĩa. Lưu tên và lựa chọn vào dòng đơn.
- **BR-4** `draft → active → inactive`, có thể kích hoạt lại sau kiểm tra. Chỉ hiện công khai sản phẩm active có SKU active. Hết tồn vẫn xem được. Danh sách hiển thị “Từ” nếu giá khác nhau. Các bộ lọc giá, màu, cỡ, còn hàng phải khớp cùng SKU tại điểm nhận đã chọn. Số đo và dung lượng so bằng số.
- **BR-5** Ghi catalog và `catalog.product.*` kèm shop trong cùng giao dịch. Ảnh được kiểm quyền sở hữu và trạng thái trước khi dùng. Chỉ owner có quyền tạo sản phẩm ở pilot. Nhân viên kho điều chỉnh tồn theo quyền. Không cấp quyền bán hoặc thay đổi số lượng qua AI.

## API, UI và nghiệm thu

Dưới `/api/v1`, `GET /industries` trả mô tả ngành và mẫu hỗ trợ. `GET /stores/:storeId/catalog-schema?categoryId=…&productKind=…` trả phiên bản và trường cho form. `POST /stores/:storeId/products` nhận tên, slug, categoryId, productKind, attributes, basePrice, options, variants và assetIds. `PATCH /stores/:storeId/products/:id` kiểm phiên bản sửa, `POST /stores/:storeId/stock-adjustments` nhận branchId, variantId, delta, reason và khóa chống trùng. `GET /shops/:slug/products` nhận bộ lọc theo hồ sơ, page, limit, sort, trả khoảng giá khớp. `GET /shops/:slug/products/:productSlug` trả thông số, lựa chọn, tồn và giá công khai.

Form sinh từ hồ sơ, gắn đơn vị tại trường, hiện lỗi cạnh giá trị. Có chế độ xem tổ hợp trước khi tạo, cảnh báo SKU trùng, lưu nháp và nút nhập tồn. Khách đổi cấu hình thì đọc lại giá, không giữ tồn nếu chưa đặt. Chi tiết so sánh điện tử dùng dữ liệu từ hai trang sản phẩm cùng loại.

- **C1** Áo M kem hết, áo M đen còn, áo L kem còn. Lọc M + kem + còn hàng không trả áo này.
- **C2** Bàn gỗ một SKU không có size tạo được, rộng 180 cm khớp lọc ≤ 180. Giá trị âm hoặc `"180 cm"` bị từ chối.
- **C3** Điện thoại 256 GB có giá riêng, đổi tên sản phẩm và sửa giá sau đặt không đổi dòng đơn. Trùng tổ hợp đảo thứ tự bị từ chối.
- **C4** Hai shop dùng cùng slug sản phẩm và SKU được. Trỏ sang danh mục, ảnh, giá trị lựa chọn hoặc chi nhánh shop khác bị từ chối.
- **C5** Khi bổ sung loại sản phẩm mới, thêm khai báo và một sản phẩm vào [dữ liệu mẫu](../../../contracts/catalog-product.v1.json). Nếu vẫn theo SKU và một điểm nhận, không thêm bảng đơn hoặc luồng checkout riêng.

## Shop tổng hợp

- **BR-6** `general` có một cây danh mục theo shop. Một danh mục bán hàng chọn một hồ sơ. Danh mục giày và áo dùng fashion với loại khác nhau, điện thoại và đồng hồ dùng electronics, bàn ghế dùng furniture, hàng đóng gói dùng general. Cho phép thêm nhóm hàng khi shop đang bán. Không cần đổi giải pháp shop.
- **BR-7** Trên danh sách chung chỉ lọc nhóm, giá và tình trạng hàng. Khi chọn nhóm, thêm thuộc tính của nhóm đó. Chuyển nhóm phải bỏ các điều kiện không còn hợp lệ. So sánh kỹ thuật chỉ giữa hai sản phẩm cùng loại. Quy cách 250 g/500 g là hai SKU bán theo gói, chưa hỗ trợ cân lẻ.
- **C6** Lọc cỡ 39 trong Giày dép, chuyển sang Điện tử không còn điều kiện cỡ. Thêm cả hai nhóm vào giỏ không mất dòng. Từ chối tạo đồng hồ có trục cỡ áo và SKU trỏ danh mục thuộc shop khác.
- **C7** Một shop tổng hợp và một shop chuyên bán cùng mã điện thoại vẫn có tồn, giá, voucher và khách riêng. Thay mẫu hoặc vị trí khối không tạo bản sao catalog.
