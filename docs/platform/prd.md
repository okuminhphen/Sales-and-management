# PRD 2.0 · Nền tảng bán lẻ cho shop chuyên ngành và tổng hợp

Cập nhật 2026-12-19 · HappyShop Platform · Chủ quyết định là chủ sản phẩm

[Trang review](README.md) · [PRD hệ thống đang chạy](../product/prd.md) · [Kế hoạch](plan.md)

## 1. Kết quả cần đạt

**Tiến độ ngày 19/12** — Đã có phần tạo và chỉnh bản nháp riêng tư của PL-01, PL-02 và PL-04 trong [Studio M1a](studio-m1a.md). Người bán có thể mô tả nhu cầu và duyệt ba mẫu có sẵn khi chưa bật AI. Phần sinh phương án bằng mô hình và các tính năng bán hàng trong tài liệu này là yêu cầu đích. [Review kỹ thuật](review-2026-12-19.md) liệt kê phần phải xử lý trước khi chuyển dữ liệu thật.

Một người bán có thể biến mô tả “tôi bán gì, cho ai” thành một trang bán hàng riêng, xem thử, điều chỉnh và nhận đơn mà không cần biết lập trình hay phối màu. Nền tảng có thể đưa thêm một ngành vào hoạt động mà vẫn dùng chung đăng nhập, giỏ, đơn, thanh toán và kho.

HappyShop đang có một cửa hàng thời trang nhiều chi nhánh. Nếu coi mỗi người bán mới là một chi nhánh, họ vẫn dùng chung danh mục, quyền toàn hệ thống và hồ sơ khách. Nếu chỉ đổi giao diện trang chủ, người bán điện thoại vẫn phải khai báo size và người mua sofa chưa thể lọc theo bề ngang. Thiết kế mới giải quyết cả quyền sở hữu, dữ liệu và cách khách ra quyết định.

| Khái niệm | Ví dụ và giới hạn |
| --- | --- |
| Nền tảng | HappyShop vận hành đăng nhập, bộ mẫu và hạ tầng. Người vận hành nền tảng không mặc nhiên là nhân viên shop. |
| Shop | Nếp sở hữu thương hiệu, danh mục, nhân viên, khách, đơn, kho và chính sách riêng. Đây là ranh giới dữ liệu (tenant). |
| Chi nhánh | Điểm nhận Quận 3 của Nếp có tồn riêng, dùng chung danh mục của Nếp. |
| Giải pháp | Chủ shop chọn thời trang & phụ kiện, điện tử, nội thất hoặc tổng hợp. Mỗi tài khoản có thể mở nhiều shop. Một shop tổng hợp có thể bán nhiều ngành trong cùng một đơn. |
| Ngành | Nội thất quy định thuộc tính, đơn vị, bộ lọc, dạng biến thể và các khối được hỗ trợ. |
| Mẫu và bản thiết kế | Mẫu cung cấp khung trang tương thích với ngành. Bản thiết kế lưu cách sắp xếp và thương hiệu của shop. AI và trình chỉnh tay cùng dùng khung này. |
| Kênh | Website là kênh đầu tiên. Một sàn bên ngoài về sau có thể nhận SKU từ chính shop đó. Máy tính và điện thoại là hai cách truy cập website. |

## 2. Hành trình cần demo

1. **Chủ shop lần đầu** mô tả nhu cầu bằng tiếng Việt, xác nhận tên, ngành và địa chỉ ngắn được gợi ý. Agent chỉ hỏi thông tin còn thiếu. Đã có shop thì bắt đầu ngay từ bản nháp đang lưu.
2. **Người không muốn tự thiết kế** xem ba phương án có giải thích hoặc giao agent chọn một phương án. Xem trước trang chủ, danh sách và chi tiết trên hai khổ màn hình, yêu cầu chỉnh một phần, so với bản trước rồi lưu. Có thể thử khi chưa đăng sản phẩm thật.
3. **Người đã có bộ nhận diện** chọn ngành và mẫu trực tiếp, thay logo, màu, ảnh, nội dung và thứ tự khối. Có thể tiếp tục với AI mà không mất phần đã làm.
4. **Chủ shop** nhập một sản phẩm, tạo SKU, khai báo điểm nhận, nhập tồn và xem điều kiện mở bán. Chỉ khi chủ shop xác nhận xuất bản, người khác mới xem được trang.
5. **Khách mua** mở link, dùng bộ lọc theo ngành, chọn đúng biến thể và điểm nhận, đăng nhập để đặt đơn. **Nhân viên** xác nhận, chuẩn bị, kiểm tra đã thanh toán hoặc thu tiền lúc nhận nếu shop cho phép, rồi bàn giao. Chủ shop thấy tồn và doanh số cập nhật đúng một lần.
6. **Chủ shop đang bán** thử giao diện cho chiến dịch mới, sửa bằng lời, kiểm tra và phát hành. Nếu không ưng, quay lại giao diện cũ mà giá, tồn, giỏ và lịch sử đơn vẫn giữ nguyên.

## 3. Phạm vi và yêu cầu

P0 là điều kiện mở thử nghiệm cho cả bốn giải pháp. P1 và P2 cần quyết định riêng về thời điểm và chi phí.

| ID | Ưu tiên | Kết quả phải quan sát được | Đặc tả |
| --- | --- | --- | --- |
| PL-01 | P0 | Tài khoản đã xác minh mở được shop và chuyển qua lại các shop có quyền. Địa chỉ duy nhất, chống tạo trùng. | [store-access](specs/store-access.md) |
| PL-02 | P0 | Khách, quản lý, nhân viên chỉ đọc và thao tác đúng shop, chi nhánh và tài nguyên. Có thể tạm ngừng mở bán. | [store-access](specs/store-access.md) |
| PL-03 | P0 | Bốn giải pháp có biểu mẫu, bộ lọc, bố cục và quyết định mua hàng khác nhau. Biến thể không cần size giả và có giá riêng khi cần. | [industry-catalog](specs/industry-catalog.md) |
| PL-04 | P0 | Tạo thủ công, xem trước, lưu, xuất bản, gỡ và khôi phục một phiên bản. Không cần deploy riêng từng shop. | [storefront](specs/storefront.md) |
| PL-05 | P0 | Agent hiểu mô tả, gợi ý ngành, đưa ba phương án có khác biệt thực, nêu lý do và có nút chọn hộ. | [store-builder](specs/store-builder.md) |
| PL-06 | P0 | Xem trước kết quả, chỉnh bằng lời, giữ phần không yêu cầu đổi, quay lại và tiếp tục thủ công. Bản live chỉ đổi do lệnh riêng của chủ shop. | [store-builder](specs/store-builder.md) |
| PL-07 | P0 | Giỏ, đơn, kho, thanh toán, thông báo và báo cáo theo shop. Khách có thể mua từ hai shop bằng cùng tài khoản. | [store-commerce](specs/store-commerce.md) |
| PL-08 | P0 | Đơn hoàn tất được bàn giao và trừ tồn. Hủy, hết hạn, thanh toán chưa rõ và hoàn tiền có đường xử lý. | [store-commerce](specs/store-commerce.md) |
| PL-09 | P0 | Giữ lịch sử HappyShop, không lộ dữ liệu qua API cũ, worker, gợi ý hoặc chat. Các tính năng chưa tách được phải đóng trước khi mở shop thứ hai. | [Database](database.md) |
| PL-10 | P1 | Hoàn thiện checkout giao hàng theo vùng, phí hàng cồng kềnh và lịch lắp đặt. Thử tên miền riêng và nhiều mẫu trong một ngành. | [Kế hoạch](plan.md) |
| PL-11 | P1 | Kết nối một kênh ngoài đã chọn, thử đồng bộ sản phẩm, đơn và tồn. | [sales-channels](specs/sales-channels.md) |
| PL-12 | P2 | Cân nhắc ứng dụng native, bộ mẫu đối tác, gói thuê bao và tính phí AI sau khi có số liệu sử dụng. | Quyết định sau pilot |
| PL-13 | P0 | Từng shop kế thừa chức năng bán online, quản lý nhân viên, chi nhánh và kho đang hoạt động trong V2. VNPay định tuyến riêng theo shop. | [Ma trận tính năng](specs/online-retail.md) |
| PL-14 | P0 | Landing page tĩnh và bản minh họa hoạt động ngay cả khi web bán hàng, API, AI hoặc DB ngừng phục vụ. | [Kiến trúc triển khai](../../apps/landing/README.md) |
| PL-15 | P0 | Một shop tổng hợp bán nhiều nhóm hàng. Dữ liệu thuộc tính, bộ lọc, lựa chọn biến thể đổi theo nhóm. Người mua dùng một giỏ và cùng giao dịch nếu chung điểm nhận. | [Danh mục](specs/industry-catalog.md) |

**Giới hạn thử nghiệm.** Tiếng Việt, VND. Chỉ bán hàng mới, thuộc [18 loại đã chốt](specs/industry-catalog.md). Giữ toàn bộ nghiệp vụ online đang hoạt động trong repo, gồm checkout nhận tại cửa hàng và VNPay. Dùng cấu hình thanh toán đã xác minh riêng cho từng shop, không dùng mặc định thông tin shop cũ. GHN/COD hiện chưa có checkout trọn vòng, đề xuất hoàn thiện ở PL-10. Chưa đưa giỏ chung nhiều chủ shop, chia tiền, POS, mã tùy chỉnh hay AI tự chạy chiến dịch vào phạm vi này.

## 4. Mục tiêu đo lường đề xuất

Đây là ngưỡng thử nghiệm để review. Dự án chưa có số đo nền cho luồng mở shop.

Lấy số bằng `npm run pilot:report` theo [hướng dẫn sau buổi thử](pilot-guide.md#đọc-số-sau-buổi-thử). Lưu JSON sau mỗi buổi vì phiên trợ lý chỉ giữ 7 ngày. Thời gian tới bản ưng ý và việc có cần giúp vẫn lấy từ phiếu quan sát.

| Câu hỏi | Cách đo | Ngưỡng đề xuất |
| --- | --- | --- |
| Chủ shop có tự dựng được trang? | Thử với 20 người mới, 5 mỗi giải pháp, từ lúc chọn cách tạo đến khi có bản xem trước ưng ý, chưa tính nhập hàng. Ghi riêng đường AI và thủ công. | Ít nhất 16/20 hoàn thành không nhờ trợ giúp, trung vị ≤ 5 phút |
| Agent có giúp giảm thao tác? | Số phiên có phương án được lưu trong tối đa hai lượt chỉnh / số phiên đã nhận phương án, tính cả phiên bỏ dở | ≥ 60%, tách theo ngành và nút chọn hộ |
| Người bán có mở được shop thật? | Shop mới xuất bản với ít nhất một SKU thật trong 24 giờ / shop mới hợp lệ, loại dữ liệu test | ≥ 50% trong đợt thử nghiệm |
| Có bán được hàng? | Shop có đơn hoàn tất đầu tiên trong 14 ngày / shop đã mở đủ 14 ngày. Báo kèm [lượt khách và tỷ lệ bỏ checkout](../../specs/038-shop-visits/spec.md) theo shop và giải pháp. | Theo dõi để đặt ngưỡng sau pilot |
| Có thể phát hành? | Bộ test hai shop, callback trùng, giành SKU cuối, AI trả sai cấu trúc, bản nháp bị đổi và dữ liệu mẫu | 0 lần lộ dữ liệu, xuất bản trái phép, bán vượt tồn hoặc ghi nhận tiền hai lần |

Mỗi tab báo tối đa một lượt vào, một lượt xem sản phẩm và một lượt mở đặt hàng mỗi shop mỗi ngày Việt Nam. Chỉ lưu số gộp, không có định danh người xem. Tỷ lệ bỏ đặt hàng ước tính bằng phần lượt mở vượt số đơn online tạo từ khi bắt đầu ghi, chia cho lượt mở. Tối thiểu 0%, không có lượt mở thì chưa tính được. Ghi rõ ngày bắt đầu đo. Chủ shop tự xem, bot và một người dùng nhiều tab có thể làm tăng số lượt.

Ghi các mốc `store.created`, `builder.options_ready`, `builder.previewed`, `builder.applied`, `storefront.published`, `order.completed` kèm ID giả danh, ngành, cách tạo, độ trễ và mã lỗi. Không đưa nội dung hội thoại, ảnh riêng hay thông tin người mua vào sự kiện đo lường. Ghi số lượt lỗi, chi phí mỗi phiên thành công và phân phối thời gian để tránh bỏ sót người dùng rời đi sớm.

## 5. Chất lượng và câu hỏi cần chốt

- Mục tiêu p95 API đọc danh mục < 300 ms với 20 shop × 1.000 sản phẩm, 50 người đọc đồng thời trong 10 phút, báo riêng cache nóng và lạnh. Tác vụ tạo phương án có trạng thái tiến độ, p95 mục tiêu ≤ 30 giây với cấu hình thử nghiệm được ghi nhận.
- Từ 360 px đến desktop, hỗ trợ bàn phím, tên nút dễ đọc, trạng thái lựa chọn có chữ, màu phải đạt kiểm tra tương phản trước khi dùng. Áp dụng [hệ thống thiết kế](../design/design-system.md) cho trang quản trị.
- Giữ xác minh email, phân quyền từ DB, giao dịch và lịch sử kiểm toán. Có thể bán hàng và sửa thủ công khi dịch vụ AI gián đoạn.
- Đã xác định [phạm vi bốn giải pháp](README.md). Cần chốt chủ dữ liệu cũ, thời điểm mở giao hàng tận nơi, hạ tầng landing độc lập và ngân sách mỗi lần AI dựng trang.
