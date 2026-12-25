# Trải nghiệm của người bán và bốn cửa hàng mẫu

Cập nhật 2026-12-18 · Đề xuất PL-03…06 · [Thử các phương án](review.html) · [Spec agent](specs/store-builder.md)

## 1. Từ trang mở shop đến lần xuất bản đầu tiên

| Màn hình | Điều chủ shop cần quyết định | Hỗ trợ và đường lui |
| --- | --- | --- |
| Mở cửa hàng | **Tạo với AI** hoặc **Tự chọn mẫu** | Không bắt đầu bằng màn hình quản lý kho trống. Nếu có nháp, hiện nút tiếp tục. |
| Mô tả bằng lời | “Tôi bán gì, cho ai, thích phong cách nào?” | Một ô nhập, ví dụ có thể thay thế. Cho chọn “Chưa có ảnh”, “Chọn giúp tôi”. AI gợi ý tên, địa chỉ và ngành để xác nhận. |
| Tự chọn | Tên, địa chỉ, một trong bốn thẻ giải pháp kèm ví dụ trang và dữ liệu cần nhập | Sửa ngành trước khi tạo, báo trùng địa chỉ tại chỗ. Dùng mẫu mặc định mà không phải điền màu hoặc logo. |
| Phương án AI | Xem ba bản thu nhỏ cùng thương hiệu. Mỗi bản có lý do, ưu tiên, phần cần chuẩn bị và một điểm đánh đổi. | Gợi ý một phương án, nút “Dùng gợi ý” hoặc “Xem cách khác”. Không yêu cầu hiểu tên mẫu kỹ thuật. |
| Xem kết quả | Chuyển Trang chủ / Danh sách / Chi tiết và Điện thoại / Máy tính. Xem khác biệt, gõ yêu cầu sửa, quay lại, lưu hoặc bỏ. | Nhãn “Chỉ bạn thấy”, cảnh báo dữ liệu mẫu. Không có nút mua thật. Giữ phần xem trước cũ khi yêu cầu mới đang xử lý. |
| Sẵn sàng mở bán | Logo hoặc tên chữ, trang hợp lệ, điểm nhận, tối thiểu một SKU có giá và tồn, không còn nội dung mẫu | Mỗi điều kiện thiếu có liên kết sửa. Xác nhận URL và bản sẽ công khai. Sau thành công, cho sao chép link và xem trang như khách. |

Trên desktop, cột trái là hội thoại hoặc danh sách khối, bên phải là bản xem trước. Trên điện thoại, dùng hai tab **Trao đổi** và **Xem thử**, giữ thanh hành động ở đáy và vị trí cuộn. Luôn có phân biệt bằng chữ giữa phương án, nháp đã lưu và trang đang bán.

## 2. Bốn trải nghiệm mua

### Mây · thời trang · `fashion/lookbook@1`

- **Trang chủ** dùng ảnh dọc 4:5, tên bộ sưu tập “Linen mỗi ngày”, nút “Xem bộ sưu tập”, dải danh mục Áo / Quần / Váy, lưới sản phẩm mới. Phiên bản ít ảnh ưu tiên danh mục và hàng có sẵn.
- **Danh sách** dùng mẫu màu kèm tên, lọc cỡ, màu, chất liệu, giá và còn hàng. Khách chọn Kem và M chỉ thấy sản phẩm có cùng một SKU thỏa hai điều kiện.
- **Chi tiết** có ảnh theo màu, bảng số đo theo cm nếu shop cung cấp, nút chọn cỡ và trạng thái hết từng cỡ. Áo kem M còn 2, L hết thì nút L bị vô hiệu hóa và có nhãn “Hết hàng”. Không suy diễn số đo.
- **Chủ shop** nhập chất liệu, các cỡ, màu đang bán, SKU, ảnh và tồn từng tổ hợp. Cho bán túi một phiên bản mà không ép thêm cỡ áo.

### Nếp · nội thất · `furniture/rooms@1`

- **Trang chủ** dùng ảnh ngang 16:9, điểm vào Phòng khách / Phòng ngủ / Góc làm việc, tiếp theo là gợi ý theo khoảng rộng. Khi chưa có ảnh không gian, ưu tiên khối lọc theo chiều ngang.
- **Danh sách** lọc theo phòng, bề ngang tối đa bằng cm, vật liệu, giá. Chọn 180 cm thấy sofa rộng 180 cm và loại sofa 181 cm. Dữ liệu thiếu bề ngang bị loại khỏi kết quả lọc.
- **Chi tiết** gắn nhãn Rộng × Sâu × Cao, hình đo, vật liệu, màu hoàn thiện, yêu cầu lắp ráp và điểm tự nhận trước nút đặt hàng. Hiện “Khách tự bố trí vận chuyển” cho hàng cồng kềnh trong pilot.
- **Chủ shop** nhập số đo theo cm, phòng, vật liệu và lưu ý nhận. Hai kích thước khác nhau dùng hai sản phẩm trong bản đầu để số đo lọc khớp. Tùy chọn hoàn thiện có thể khác giá.

### Volt · điện tử · `electronics/compare@1`

- **Trang chủ** đặt ô tìm kiếm dễ thấy, lối tắt theo loại thiết bị, nhóm theo thương hiệu và bảng so sánh. Giữ thông số quan trọng đọc được khi thiếu ảnh.
- **Danh sách** lọc theo loại, hãng, RAM, dung lượng và giá. So sánh tối đa hai sản phẩm cùng loại trong shop. Trên điện thoại ghim tên hai máy và cho cuộn bảng theo chiều dọc.
- **Chi tiết** làm nổi cấu hình đang chọn, giá, tình trạng hàng và số tháng bảo hành. Chọn 128 GB giá 8.490.000₫ hoặc 256 GB giá 9.490.000₫, cập nhật cả SKU và tồn. Trường không có dữ liệu hiển thị “Chưa công bố”.
- **Chủ shop** chọn loại thiết bị để hiện đúng trường. Đồng hồ có thể chọn cỡ mặt 40/44 mm. Tai nghe không phải nhập RAM hoặc dung lượng. Bảo hành 0 tháng khác với chưa khai báo.

### Góc Phố · cửa hàng tổng hợp · `general/departments@1`

- **Trang chủ** có tìm kiếm chung, lối vào Giày dép / Quần áo / Điện tử / Tạp hóa / Nội thất và khối gợi ý theo danh mục. Có thể chọn ảnh lớn hoặc danh sách giá nhanh.
- **Danh sách** bắt đầu với bộ lọc chung. Chọn giày hiển thị cỡ EU. Chọn điện thoại hiển thị dung lượng, đồng hồ dùng kích cỡ mặt, hàng đóng gói dùng khối lượng.
- **Chi tiết** dùng mẫu của loại hàng, giữ màu, logo, giỏ và checkout chung. Hàng nhiều loại có thể cùng một đơn khi đủ tồn tại điểm nhận.
- **Chủ shop** quản lý một cửa hàng. Khi thêm hàng, chọn danh mục và loại sản phẩm trước khi nhập thông số. Không cần tạo thêm shop cho mỗi nhóm.

## 3. Phạm vi cá nhân hóa

| Có thể chỉnh bằng AI hoặc bằng tay | Khóa theo hệ thống |
| --- | --- |
| Tên hiển thị trong phần giới thiệu, khẩu hiệu, giọng văn, màu trong bảng cho phép, cặp font, mật độ, tỉ lệ và cách cắt ảnh | Chủ sở hữu, địa chỉ web đã xác nhận, ngành, đăng nhập, script, điều hướng thanh toán |
| Thứ tự và biến thể các khối hợp lệ, nút dẫn tới trang nội bộ, nhóm sản phẩm có thật, vị trí thông số và gợi ý | Giá, tồn, ưu đãi, điều kiện bảo hành, chứng nhận, phí giao, thông tin khách và trạng thái đơn |

Trang chủ cho phép 1–8 khối nội dung thuộc [tám loại đã chốt](../../specs/011-storefront-contract/contracts/storefront-config.md). Bản đầu có 4 bảng màu: hồng đất, xanh biển, kem, xanh lá. Header, footer và vùng giao dịch do hệ thống thêm. Danh sách luôn có lưới hàng, chi tiết luôn có tên, giá, chọn SKU, tồn, thông tin bắt buộc theo ngành và nút hành động. Không cho ẩn cảnh báo tự nhận. Khi khối tùy chọn hết sản phẩm thì ẩn khối, khi hết hàng toàn shop vẫn xem được danh mục với trạng thái hết hàng. Ảnh lỗi dùng ô giữ chỗ trung tính. Bộ lọc không ra kết quả có nút “Xóa bộ lọc”.

## 4. Cách đánh giá bản xem trước

Kiểm ở 360, 768 và 1440 px. Thử logo dài, thiếu ảnh, tên tiếng Việt dài, giá nhiều chữ số, đổi SKU, hết hàng, danh mục rỗng, mất mạng và quay lại tab có dữ liệu cũ. Chuyển ngành bằng cách mở shop khác phải đổi cả điều hướng, bộ lọc, thông tin chi tiết và giỏ. Tất cả nút tương tác dùng được bằng bàn phím, có focus rõ và thông báo thay đổi cho trình đọc màn hình.
