# HappyShop Platform · Bản thiết kế để review

Cập nhật 2026-12-19 · Bản 0.4 · **Đã thử tạo shop, chọn trong ba phương án và lưu nháp riêng tư. Chưa phát hành đa shop.**

Mốc đối chiếu là [HappyShop hiện tại](../product/prd.md) trên `develop`, commit `6bf109b` và Database V2 revision 4.

## Kết quả review và triển khai

Đọc [review ngày 19/12](review-2026-12-19.md), [kế hoạch cập nhật](plan.md) và [hướng dẫn thử Studio](studio-m1a.md). Web đã đăng nhập có [bước xác nhận](evidence/guide-start.png) và [ba phương án](evidence/guide-review.png) từ mẫu có sẵn. Mô tả được phân loại cục bộ. Phần sinh thiết kế bằng mô hình ngôn ngữ và lưu phiên AI phía máy chủ còn trong kế hoạch.

## Thử trực tiếp

Mở [landing page độc lập](../../apps/landing/index.html) hoặc [HappyShop Studio](../../apps/landing/studio.html). Chọn ví dụ **Cửa hàng tổng hợp**, nhận gợi ý, xác nhận tên rồi xem ba phương án. Thử “Đổi nền sang xanh lá”, “Dùng ảnh lớn” hoặc “Đổi tiêu đề thành Góc quen của bạn”. Lưu nháp, xác nhận **Mở bán thử**, thêm giày và điện thoại vào cùng giỏ, thanh toán thử rồi về quản lý để bàn giao. Chọn **Cửa hàng của tôi** để thêm shop. Chuyển giữa Minh Anh và Hoàng Nam để kiểm tra trải nghiệm từng chủ.

Bản HTML chạy cục bộ, xử lý từ khóa và dùng dữ liệu mẫu trong trình duyệt. Việc đổi chủ là mô phỏng UI, không có xác thực thật. Xem [cách chạy và giới hạn](../../apps/landing/README.md).

## Nếu bạn là người mở shop

Bạn đăng ký một lần, bấm **Mở cửa hàng** và chọn **Tạo với AI** hoặc **Tự chọn mẫu**.

> “Tôi bán sofa tối giản cho căn hộ nhỏ, tên là Nếp. Tôi chỉ có ảnh từng món và cũng không rành thiết kế.”

Agent gợi ý ngành nội thất và địa chỉ `/s/nep-home`. Sau khi bạn xác nhận, agent đưa ra ba cách trình bày với ảnh minh họa và lý do chọn. Bạn chọn **Vừa căn hộ** hoặc bấm **Chọn giúp tôi**. Agent dựng trang chủ, danh sách và trang sản phẩm để bạn xem thử. Bạn có thể nói “đưa kích thước lên trước, giữ màu nền”, xem chỗ đã đổi rồi **Dùng bản này**. Mẫu thủ công cũng mở trong cùng trình chỉnh sửa.

Bản vừa nhận chỉ mình bạn thấy. Thêm điểm nhận, sản phẩm thật và tồn kho, kiểm tra lại trên điện thoại rồi bấm **Xuất bản**. Khách mở đường dẫn sẽ thấy đúng cửa hàng của bạn.

| Shop mẫu | Chủ shop nhập gì | Khách thấy gì trước khi mua |
| --- | --- | --- |
| **Mây** · `/s/may-wear` | Áo linen, túi xách, bảng cỡ | Bộ sưu tập ảnh dọc, gợi ý chọn cỡ, màu và cỡ còn hàng |
| **Nếp** · `/s/nep-home` | Sofa, phòng khách, vải bố, 180 × 85 × 78 cm | Ảnh theo phòng, lọc bề ngang, sơ đồ kích thước và lưu ý tự nhận |
| **Volt** · `/s/volt-tech` | Điện thoại 128/256 GB, đồng hồ 40/44 mm | Tìm theo cấu hình, so sánh hai máy, đổi dung lượng thấy đúng giá và tồn |
| **Góc Phố** · `/s/goc-pho` | Giày, quần áo, cà phê, đồng hồ, điện thoại và bàn trà | Duyệt theo danh mục, biến thể đúng loại, một giỏ và một đơn trong shop |


## Phạm vi đã xác định và các đề xuất cần review

| Mã | Thiết kế hiện tại | Điểm cần lưu ý |
| --- | --- | --- |
| D1 | Nền tảng cho nhiều shop độc lập. Một tài khoản có thể tạo, quản lý và sở hữu nhiều shop. Mỗi shop có URL và nhiều chi nhánh. | Sàn tìm kiếm chung, giỏ nhiều người bán và chia tiền sẽ cần thêm thiết kế riêng. |
| D2 | Bốn giải pháp gồm thời trang & phụ kiện, điện tử, nội thất và tổng hợp. Mỗi giải pháp có ba cách bố trí. | Shop tổng hợp dùng hồ sơ thuộc tính theo danh mục, có chung quyền, kho và checkout trong shop. Bản đầu có [18 loại hàng](specs/industry-catalog.md), chỉ bán hàng mới. |
| D3 | Web responsive trước. Điểm vào là `/s/{slug}`. Ứng dụng native, tên miền riêng và kết nối sàn ở giai đoạn sau. | Nếu “đa nền tảng” bắt buộc có kênh ngoài ngay, chọn một kênh thí điểm và đưa đồng bộ kho lên trước đợt mở bán. |
| D4 | Mọi shop kế thừa bộ tính năng bán online của repo, gồm cả VNPay với cấu hình riêng đã xác minh. | [Ma trận kế thừa](specs/online-retail.md) phân biệt tính năng đang hoạt động với giao hàng GHN/COD còn dang dở. |
| D5 | Giữ dữ liệu cũ cho một shop `happyshop` sau khi xác minh chủ sở hữu và đối soát. | Nếu dữ liệu thuộc nhiều đơn vị, cần bảng ánh xạ quyền sở hữu trước khi chuyển đổi. |

**D6 · Quyền của AI.** Đề xuất đưa agent vào bản đầu. Agent thiết kế bằng các khối đã hỗ trợ, chỉ tạo phương án xem trước. Chủ shop quyết định lưu bản nháp và xuất bản ở hai bước riêng. [Đọc luồng AI và ví dụ hội thoại](specs/store-builder.md).

**D7 · Landing page riêng.** Trang giới thiệu có thể triển khai độc lập với Studio thật, API, AI và PostgreSQL. Khi có sự cố vẫn xem được giải pháp và demo tĩnh.

**Khuyến nghị thử trước** với một shop thời trang và một shop nội thất cùng dùng mã SKU `SP01`. Cho cùng một người mua mở hai tab rồi đặt hàng. Nếu giá, giỏ, kho, thao tác nhân viên hoặc giao diện bị lẫn, dừng mở rộng. Đưa điện tử vào ngay sau đó để kiểm chứng biến thể có chênh lệch giá.

## Bản đồ chức năng và thứ tự xây dựng

| Module | Đầu ra có thể kiểm tra | Phụ thuộc trực tiếp |
| --- | --- | --- |
| [store-access](specs/store-access.md) | Chủ shop, nhân viên, người mua và ranh giới dữ liệu của từng shop | Tài khoản V2 |
| [industry-catalog](specs/industry-catalog.md) | Hồ sơ ngành, thuộc tính, SKU, giá và tồn theo điểm nhận | store-access |
| [storefront](specs/storefront.md) | Đăng ký shop với mẫu mặc định, chỉnh sửa, xem trước, xuất bản và khôi phục | store-access, industry-catalog |
| [store-builder](specs/store-builder.md) | Agent hỏi nhu cầu, đề xuất, dựng bản xem thử và sửa theo phản hồi | storefront |
| [store-commerce](specs/store-commerce.md) | Giỏ riêng, đặt hàng, nhận tiền, bàn giao và báo cáo | store-access, industry-catalog, storefront |
| [online-retail](specs/online-retail.md) | Kiểm thử tính năng bán lẻ và quản trị hiện có trên từng shop | store-commerce |
| [sales-channels](specs/sales-channels.md) | Đưa SKU lên kênh bán thứ hai và đối soát đơn, kho | store-commerce, sau đợt thử nghiệm |

Tách việc **tạo shop** khỏi **hiển thị shop** trong thiết kế kỹ thuật. Người bán chỉ thực hiện một lần đăng ký. Thứ tự trên biểu diễn phụ thuộc khi phát triển. Landing page không phụ thuộc runtime bán hàng. Sau khi có storefront, có thể làm agent và luồng mua hàng song song. Phần đã chạy thử sớm trong M1a gồm tạo shop và sửa nháp riêng tư bằng tay hoặc từ gợi ý mẫu.

## Đọc theo mục đích

- [PRD](prd.md) xác định đối tượng, phạm vi, thước đo và tình huống cần demo.
- [Thiết kế trải nghiệm từng ngành](templates.md) mô tả hành trình và màn hình cho chủ shop, khách mua và người dùng điện thoại.
- [Kiến trúc](architecture.md) và [ADR-0003](../adr/0003-multi-store-platform.md) giải thích cách tận dụng Web, API, AI và workers hiện có.
- [Database](database.md) có ERD rút gọn, ánh xạ từ V2, ràng buộc và phương án chuyển đổi. [DBML đầy đủ](target-schema.dbml) là mô hình đề xuất độc lập để mở trong công cụ xem ERD.
- [Kế hoạch](plan.md) có thứ tự triển khai, kịch bản nghiệm thu và điều kiện dừng. [Danh sách công việc](todo.md) đi sâu theo từng phần.
