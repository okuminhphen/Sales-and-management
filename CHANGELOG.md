# Changelog

Các thay đổi đáng chú ý của HappyShop. Định dạng theo [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
đánh số theo [Semantic Versioning](https://semver.org/). Cách phát hành nằm ở [quy trình release](docs/process/release.md).

## [Unreleased]

Chưa có tag phát hành nào. Mục này gồm các thay đổi từ 2026-12-19.

### Added

- [API hộp thư của shop](specs/041-shop-inbox/spec.md) cho chủ shop và người có quyền toàn shop xem, trả lời và đánh dấu hội thoại đã xử lý. Tin khách chưa thấy vẫn cần trả lời. Chạy migration 0024 lên revision 21 trước khi triển khai. Hội thoại cũ có tin bắt đầu ở trạng thái cần trả lời. Trang Tin nhắn trong khu quản trị dùng các API này, menu hiện số hội thoại cần trả lời. Khung chat của khách ghi rõ tin nào của cửa hàng.

- [Thông báo đơn hàng](specs/039-order-notifications/spec.md) cho chủ shop và nhân viên có quyền đọc đơn. Đơn trả tại quầy và đơn 0 đồng báo ngay, VNPay báo khi đã trả đủ. Khách nhận thông báo khi shop xác nhận, báo sẵn sàng nhận, hủy, bàn giao xong hoặc khi đơn tự hủy vì hết hạn. Thông báo sẵn sàng ghi hạn nhận theo giờ Việt Nam nếu có. API `GET /notifications/my` thêm `order` để web mở đúng đơn trong shop.

- [API mã giảm giá cho shop](specs/040-shop-vouchers/spec.md) cho phép tìm, tạo, sửa, tạm dừng và bật lại mã. Lượt dùng gồm cả đơn đang giữ chỗ. Khách cần báo giá lại sau khi mã thay đổi. Đơn đã đặt giữ nguyên ưu đãi. Trang Mã giảm giá trong khu quản trị dùng các API này, có tìm kiếm, lọc trạng thái và phân trang.

- [Báo cáo lượt khách](specs/038-shop-visits/spec.md) cho từng shop và HappyShop, kèm lượt xem sản phẩm, mở đặt hàng, đơn online và tỷ lệ bỏ đặt hàng ước tính. `pilot:report` có số tổng và bốn giải pháp. Chạy migration 0023 lên revision 20 trước khi triển khai API. Lượt bắt đầu có khi web gửi bước đầu tiên.

- `npm run pilot:report` đọc [số đo đợt thử với chủ shop](docs/platform/pilot-guide.md#đọc-số-sau-buổi-thử) theo bốn giải pháp. Có bảng tiếng Việt và JSON gộp, lọc theo ngày tạo và loại shop nội bộ. Lưu sau mỗi buổi vì phiên trợ lý chỉ giữ 7 ngày.

- Chủ shop có thể [tải và dùng lại ảnh trong Studio](specs/036-shop-photos/spec.md) cho phần mở đầu và giới thiệu. Mỗi shop giữ tối đa 100 ảnh và có thể xóa ảnh chưa dùng. Bản đã lưu và phương án còn áp dụng được giữ nguyên ảnh. Tải ảnh vẫn tiếp tục khi chuyển khối. Trợ lý giữ cả ảnh và mô tả của các khối giới thiệu theo thứ tự khi tạo phương án. Chạy `db:migrate` lên revision 19 và duy trì worker dọn ảnh catalog.

- Bài B có 20 đầu bài tiếng Việt và 8 bài giữ kín, lệnh chấm lại ngoại tuyến, [kết quả ban đầu](docs/platform/evidence/assistant-briefs-2026-12-27.md) và [hướng dẫn thử với chủ shop](docs/platform/pilot-guide.md).

- Web tự gia hạn phiên khách và quản trị khi còn làm việc. Mỗi JWT sống tối đa 15 phút. Cần đăng nhập lại sau 2 giờ từ lần cấp gần nhất hoặc 12 giờ từ lúc đăng nhập. Đăng xuất và đổi mật khẩu chặn gia hạn bằng token cũ khi các dịch vụ hoạt động bình thường.

- Lệnh `npm run db:seed:demo --workspace @sales/api` nạp 12 sản phẩm có ảnh và tồn tại hai điểm nhận hàng của `happyshop` trên máy cá nhân. Chạy lại giữ nguyên các món đã nhập.

- Bảng lệnh nhanh trong quản trị mở bằng Ctrl+K hoặc Cmd+K, tìm được tiếng Việt không dấu và chỉ hiện các tab theo vai trò.

- Bản nháp Store Studio: tạo shop, chọn giải pháp ngành, xem thử và lưu nháp riêng tư. Tắt mặc định bằng cờ.
- Schema revision 5: mọi dữ liệu bán hàng thuộc một shop, mã nghiệp vụ chỉ duy nhất trong shop.
- Schema revision 6: lệnh ghi không nêu shop bị từ chối, thay vì rơi vào HappyShop. Khi cập nhật: dừng API và worker, chạy `db:migrate`, rồi khởi động lại.
- Chủ shop riêng cho `happyshop` qua lệnh `db:claim-store`. Quyền được phân giải theo từng shop.
- Mỗi shop có trang mua hàng riêng ở `/s/{slug}` và API ở `/api/v1/shops/{slug}`.
- Mỗi shop có khu quản trị riêng ở `/stores/{storeId}/admin`, dùng được từ lúc còn là bản nháp. Chỉ chủ và nhân viên của shop vào được. `/admin` vẫn là của HappyShop.
- Chủ shop cấp vai trò quản lý chi nhánh, bán hàng hoặc kho cho nhân viên ngay trong hồ sơ, liên kết tài khoản bằng email. Nhân viên bán hàng và kho có menu riêng. Khi cập nhật: chạy lại `db:seed` để ba vai trò có quyền.
- Hợp đồng cho trình dựng cửa hàng: biểu mẫu của 18 loại hàng, cấu hình trang phiên bản 2 với tám loại khối, 12 bố cục dựng sẵn và bốn shop mẫu. Chưa có màn hình hoặc API nào dùng.
- API sản phẩm theo ngành: đọc và lưu cả sản phẩm một lần, nhập tồn, danh sách và chi tiết công khai với bộ lọc theo nhóm hàng. [Hợp đồng](specs/016-product-options/contracts/product-api.md).
- Form sản phẩm theo ngành trong khu quản trị: chọn loại hàng, nhập lựa chọn, SKU tự lập, sửa tồn ngay tại dòng SKU. Nội dung chưa lưu được giữ khi rời màn hình hoặc phải đăng nhập lại.
- Khách mua được mọi loại hàng theo đúng SKU: chọn cỡ, màu, dung lượng hoặc không phải chọn gì, giá và tồn đổi theo. Danh sách có bộ lọc lấy từ hàng đang bán, tìm tên không cần gõ dấu. [Spec](specs/019-shop-by-sku/spec.md).
- Trang mua hàng của mỗi shop dựng từ khối theo cấu hình đã xuất bản: sáu loại khối, bốn bảng màu, hai cặp chữ, bốn kiểu danh sách. HappyShop giữ trang hiện tại. Khi cập nhật: triển khai API trước web. [Spec](specs/021-storefront-blocks/spec.md).
- Chủ shop tự mở bán: sửa trang theo từng khối, xem trước bằng chính trang thật ở khổ máy tính và điện thoại, mở bán, ngừng bán và dùng lại bản cũ. Màn hình liệt kê việc còn thiếu trước khi mở. Quản trị nền tảng tạm ngưng hoặc khôi phục một shop qua API. Khi cập nhật: triển khai API và web cùng lúc. [Spec](specs/022-publish-shop/spec.md).
- Đủ tám loại khối cho cả bốn giải pháp: khối điểm nhận hàng, bảng so sánh hai máy cùng loại, tìm nhanh theo một nhóm ở shop tổng hợp. Trang đồ nội thất ghi kích thước trên một dòng, điểm nhận và việc khách tự bố trí vận chuyển. Khi cập nhật: triển khai API trước web. [Spec](specs/023-four-solutions/spec.md).
- Trợ lý dựng cửa hàng ở server: đọc mô tả để gợi ý giải pháp và tên shop, đề xuất ba trang, sửa một trang theo lời. Mọi kết quả được kiểm lại và không tự đổi trang của shop. Tắt mặc định, [cách bật](docs/operations/configuration.md). [Spec](specs/024-store-assistant/spec.md).
- Trợ lý trong Studio: chủ shop mô tả một lần, xem ba trang, sửa bằng lời, khóa phần muốn giữ và dùng một bản làm nháp. Mở lại Studio thì thấy tiếp phiên đang dở. Khi cập nhật: triển khai API trước web. [Spec](specs/025-assistant-studio/spec.md).
- Khách của shop đã đóng vẫn đăng nhập và xem được đơn cũ ở địa chỉ của shop. [Spec](specs/026-shop-cart/spec.md).
- Khách thấy tổng tiền thật, điểm nhận nào đủ hàng và voucher giảm bao nhiêu trước khi đặt. Khách chọn trả tiền mặt khi nhận hoặc VNPay. [Spec](specs/027-quote-checkout/spec.md).
- Shop bán trọn một đơn trả tiền mặt: xác nhận, báo sẵn sàng, thu tiền và bàn giao trong khu quản trị. Bàn giao ghi khoản thu, trừ kho và voucher một lần. [Spec](specs/028-pickup-handover/spec.md).
- Mỗi shop nhận tiền bằng tài khoản VNPay riêng, tự kết nối ở mục **Nhận tiền** trong khu quản trị. VNPay phải xác nhận trước khi bật, chuỗi bí mật được mã hóa. Schema revision 15. Khi cập nhật: đặt `PAYMENT_CONFIG_KEY`, dừng API và worker, chạy `db:migrate`, rồi triển khai API và web cùng lúc. [Spec](specs/029-shop-vnpay/spec.md).
- Đơn đã trả mà không giao được: nhân viên báo sự cố, chủ shop tạo khoản hoàn, chuyển tiền rồi nhập mã giao dịch. Hoàn xong thì đơn hủy, hàng và voucher quay lại. Worker mới `payment:reconcile` hỏi VNPay về khoản chưa có kết quả, nên đơn khách bỏ dở không giữ hàng mãi. Schema revision 16. Khi cập nhật: dừng API và worker, chạy `db:migrate`, triển khai API và web cùng lúc, rồi chạy worker mới. [Spec](specs/030-refund-reconcile/spec.md).
- Mục **Đơn hàng** mở ra bằng các đơn đang chờ shop, kèm lý do và số đếm. Lọc, tìm và phân trang ở máy chủ. Mục **Báo cáo** cho chủ shop và quản lý chi nhánh xem doanh số, số đơn đã giao và tiền hoàn theo ngày hoặc tháng. Mã đơn mới gồm 8 ký tự dễ đọc. Schema revision 17. Khi cập nhật: dừng API và worker, chạy `db:migrate` rồi `db:seed` để có quyền xem báo cáo, triển khai API và web cùng lúc. [Spec](specs/031-orders-reports/spec.md).
- Đơn chưa trả tiền quá hạn giữ hàng được hủy cả đơn, hàng và voucher quay lại ngay. Worker `inventory-reservation:expire` phải chạy đều.
- Xem thử của shop chưa có sản phẩm dùng hàng minh họa có nhãn ở cả trang chủ, danh sách và chi tiết.
- Schema revision 13: ba bảng phiên, lượt và phương án của trợ lý. Khi cập nhật: chạy `db:migrate` rồi khởi động lại API.
- Đăng nhập một lần rồi mở khu quản trị của mọi shop trong **Cửa hàng của tôi**. Đầu trang quản trị luôn có tên và địa chỉ shop, menu có **Đổi cửa hàng**. Đăng xuất ở một nơi thì đóng mọi shop đã mở bằng lần đăng nhập đó.
- Form tạo shop dùng thẻ ngành, báo lỗi tại từng ô và giữ nội dung khi phải đăng nhập lại.
- Shop mới có sẵn danh mục của giải pháp đã chọn, chủ shop sửa hoặc xóa được. **Cửa hàng của tôi** hiện cả shop bạn làm nhân viên, kèm vai trò.
- Schema revision 7: mỗi danh mục gắn một hồ sơ hàng. Khi cập nhật: dừng API và worker, chạy `db:migrate`, rồi khởi động lại.
- Khách có tài khoản đăng nhập được ở shop mới bằng email và mật khẩu cũ. Shop mới không nhận số điện thoại, địa chỉ hay điểm từ shop khác.
- Quy trình Spec Kit, constitution và bộ tài liệu cho người đóng góp.
- Lệnh `db:rehearse` sao lưu database, phục hồi, nâng cấp bản sao và đối soát từng cột trước khi phát hành.
- Lệnh `ops:check` báo khoản VNPay chưa rõ, tiền của đơn đã hủy và hàng giữ quá hạn, để bộ lập lịch gọi mỗi 5 phút. [Runbook](docs/operations/runbook.md#cảnh-báo-cho-người-trực).
- Bộ thử tải với 200 shop và 200.000 đơn. [Cách chạy](docs/quality/testing-strategy.md#thử-tải).

### Changed

- Làm mới trang giới thiệu HappyShop với khung xem thử theo ngành, bốn shop mẫu và bộ lọc sản phẩm. Trang giới thiệu và Studio mô phỏng dùng chung danh mục, màu sắc và phông Be Vietnam Pro cục bộ. Bản dùng thử không phát sinh đơn hàng hay tiền thật.

- Làm mới giao diện mua hàng và quản trị. Trang mua hàng giữ màu, chữ và nội dung theo từng cửa hàng. Quản trị mặc định dùng giao diện tối và giữ lựa chọn sáng đã lưu.
- Trang đăng ký dùng cùng bố cục, ô nhập và nút với trang đăng nhập. Studio giữ đệm quanh biểu mẫu và chỉ vẽ thông báo khi có nội dung.
- Web dùng font Be Vietnam Pro cục bộ và hiệu ứng CSS theo tùy chọn giảm chuyển động của trình duyệt.

- **Breaking:** bỏ `GET /order/read` (không kèm mã khách) và `GET /order/branch/:branchId`. Dùng `GET /orders`. Doanh thu ở trang tổng quan tính theo ngày giao thay vì ngày đặt. Nhân viên bán hàng không còn thấy doanh thu.
- **Breaking:** shop khác HappyShop không còn dùng tài khoản VNPay trong biến môi trường. Shop chưa kết nối tài khoản riêng chỉ nhận tiền mặt. Khoản đã mở trước đó vẫn được ghi nhận. Production không còn bắt buộc `VNP_TMN_CODE` và `VNP_HASH_SECRET`.
- **Breaking:** bỏ `POST /order/:orderId/confirm` và `/cancel`. Dùng `POST /orders/:orderId/confirm`, `ready`, `handover`, `cancel`. Hủy đơn phải ghi lý do. Triển khai API, worker và web cùng lúc. [Hợp đồng](specs/028-pickup-handover/plan.md).
- **Breaking:** bỏ `POST /order/create`. Dùng `POST /checkout/quotes` rồi `POST /orders`. Schema revision 14 ghi cách trả tiền của đơn. Khi cập nhật: dừng API và worker, chạy `db:migrate`, rồi triển khai API và web cùng lúc.
- **Breaking:** bỏ `POST /cart/add` và `PUT /cart/update`. Dùng `PUT /cart/items/:variantId` với số lượng muốn có và số lượng đang thấy, gửi lại không cộng hai lần. `GET /shops/:slug` thêm `open`. Triển khai API và web cùng lúc. [Hợp đồng](specs/026-shop-cart/plan.md).
- **Breaking:** `PUT /stores/{id}/storefront/draft` chỉ nhận cấu hình trang phiên bản 2. Lỗi dữ liệu của Studio có mã `INVALID_INPUT` thay cho `INVALID_STUDIO_INPUT`. [Hợp đồng](specs/022-publish-shop/contracts/storefront-http.md).
- **Breaking:** bỏ `/size/*`, `/product/create`, `/product/update`, `/product/read` và các đường sản phẩm theo cỡ khác. Dùng `/catalog/products` để quản lý, `/products` để bán. Tồn kho, yêu cầu nhập hàng và phiếu chuyển trả `productVariantId` và `choices` thay cho `productSizeId` và `size`. Giỏ dùng `cartItemId`. [Bảng đổi tên](specs/020-remove-sizes/contracts/stock-api.md).
- Schema revision 12: bỏ bảng `sizes`. Cỡ của từng SKU đã nằm trong lựa chọn từ revision 10. Khi cập nhật: dừng API, worker và AI service, chạy `db:migrate`, rồi triển khai API, AI và web cùng lúc.
- **Breaking:** `POST /cart/add` nhận `productVariantId` thay cho cặp `id` và `sizeId`. Giỏ và đơn trả `choices` thay cho `size` và `productSize`. Triển khai API và web cùng lúc.
- Schema revision 11: mọi câu truy vấn nêu shop của dữ liệu, và bớt một index ở 42 bảng nên ghi đơn, sản phẩm nhẹ hơn. API không đổi. Khi cập nhật: dừng API, worker và AI service, chạy `db:migrate`, rồi khởi động lại bằng phiên bản mới.
- Schema revision 10: sản phẩm có lựa chọn riêng như cỡ, màu, dung lượng. SKU có giá riêng, đơn giữ mọi lựa chọn lúc đặt. Khách chỉ nhận hàng ở chi nhánh bật nhận hàng, chi nhánh đang có giữ như cũ, kho mới mặc định tắt. Khi cập nhật: dừng API, worker và AI service, chạy `db:migrate`, rồi khởi động lại bằng phiên bản mới.
- Schema revision 9: khóa chính của dữ liệu bán hàng gồm cả shop, để sau này tách được dữ liệu theo shop. Tốc độ và API không đổi. Khi cập nhật: dừng API, worker và AI service, chạy `db:migrate`, rồi khởi động lại bằng phiên bản mới.
- Schema revision 8: danh sách đơn của shop, chi nhánh và khách, cùng danh sách sản phẩm, đọc nhanh cả khi shop có hàng trăm nghìn đơn. Khi cập nhật: dừng API, worker và AI service, chạy `db:migrate`, rồi khởi động lại bằng phiên bản mới.
- **Breaking:** chuyển từ MySQL 8.4 sang PostgreSQL 17. Biến `MYSQL_*` đổi thành `DATABASE_*`.
- Catalog, chi nhánh, nhân viên, tồn kho và chuyển kho chỉ đọc và ghi trong một shop.
- Khách hàng, giỏ, voucher, đơn, giữ hàng và worker hết hạn chỉ đọc và ghi trong một shop.
- Thanh toán, trạng thái hoàn tiền, nhập lại hàng trả và phiếu giao chỉ đọc và ghi trong một shop. IPN của VNPay ghi vào shop của khoản thanh toán.
- Đánh giá, yêu thích, lượt xem, hội thoại, tin nhắn và thông báo chỉ đọc và ghi trong một shop.
- Chat, gợi ý và tìm kiếm của AI chỉ dùng sản phẩm và hành vi của một shop. Khi cập nhật: triển khai API trước AI, rồi chạy `sales-ai-sync-catalog`.
- Mỗi kết nối Socket.IO thuộc một shop và chỉ nhận tin của shop đó.
- Phiên đăng nhập và giỏ của khách chưa đăng nhập tách theo shop trên trình duyệt. Phiên và giỏ HappyShop đang có được giữ nguyên.
- Trợ lý tự giới thiệu bằng tên shop của trang.
- Khách trả tiền qua VNPay được đưa về trang của shop bán đơn đó.
- Sự kiện gửi qua RabbitMQ có thêm `storeId` và `schemaVersion`.
- PostgreSQL và Redis local chỉ nghe trên `127.0.0.1`.

### Removed

- Gỡ `GET /voucher/read` công khai để bảo vệ mã riêng của shop. Trang quản trị chuyển sang `GET /vouchers` có phân quyền và phân trang.

### Fixed

- Bảng trong khu quản trị giữ cột nút thao tác ở mép phải khi màn hình hẹp và không bẻ đôi mã đơn. Hộp thoại có biểu mẫu mở ra ở ô nhập đầu tiên thay vì cuộn xuống nút Hủy.
- Sửa [37 lỗi giao diện](docs/platform/evidence/frontend-fixes-2027-01-01.md): giỏ khách không cộng đôi khi mở hai tab, trang quản trị tải đủ danh mục và banner khi có hơn 20 mục, ngày giờ quản trị theo giờ Việt Nam, menu, chat và đặt hàng dùng được ở 360px và bằng bàn phím.
- Shop đã gỡ trang hoặc bị tạm ngưng chỉ cho khách đã đăng nhập của shop xem danh sách điểm nhận để tra đơn cũ.
- Kiểm tra giá bán làm tròn theo đồng, báo lỗi tổng đơn vượt giới hạn và từ chối báo cáo năm 0000.
- Tách URL kiểm thử web, đồng bộ iframe Studio và cho phép ảnh 5 MiB qua Nginx. Image phát hành nhận hai cờ Studio và trợ lý.
- Thêm profile dọn ảnh, dọn phiên hết hạn khi AI tắt, tách khởi động API khỏi AI và cảnh báo tồn đang chờ thanh toán. Worker bỏ qua sớm các khoản đã thu hoặc chưa rõ kết quả.

- Trợ lý thiết kế báo kết quả ngay cạnh biểu mẫu vừa gửi và giữ tiêu điểm bàn phím trong lúc chờ lẫn khi nhận câu trả lời.

- Trợ lý hỏi rõ trở ngại khi không sửa được trang, nhắc những phần đang khóa và hỏi lại ngành nếu chủ shop chỉ nêu nhóm hàng chung và kiểu trang. Dịch vụ ghi mã từ chối theo từng lần trả lời để tra lỗi mà không ghi lời người dùng.

- Trên Windows, `start-local.cmd` tự chạy và chờ worker dựng shop khi bật trợ lý, báo cấu hình còn thiếu và tránh chạy trùng với Compose. `stop-local.cmd` dừng cả worker này.

- Trợ lý vẫn dựng ba phương án khi mô tả có lời hứa bán hàng và bỏ các lời hứa đó khỏi trang. Khi sửa trang, trợ lý dùng câu hỏi viết sẵn để hướng dẫn chủ shop tự nhập chính sách bán hàng trong Studio.
- Trợ lý có thể sửa lời giải thích lệch bố cục. Báo cáo tách vi phạm, câu cần đọc và lỗi giải thích.
- Trợ lý giữ câu hỏi khi ngành chưa rõ, kiểm lời hứa bán hàng, dữ kiện, màu, tìm kiếm và ảnh trước khi trả trang. Dịch vụ thử lại một lần khi Gemini trả 503, vẫn giữ lượt sửa và đếm số lần gọi.

- Chat và trợ lý dựng shop mặc định dùng `gemini-3.5-flash-lite`. Log cảnh báo ghi loại lỗi, mã HTTP và trạng thái nhà cung cấp. Khi khách ngắt kết nối, dịch vụ AI ghi nhận 499 thay vì lỗi máy chủ 500.
- Trang Đơn hàng hiển thị tên chi nhánh nhận hàng và dùng chung nhãn “Hoàn tất” với Tổng quan.
- Gợi ý sản phẩm và chat dùng Gemini bất đồng bộ. Khi tìm kiếm ngữ nghĩa quá 2,5 giây, hệ thống dùng TF-IDF. Mỗi yêu cầu có tối đa 9 giây để API kịp trả kết quả hoặc báo lỗi.
- Web hiển thị thông báo tiếng Việt khi đăng nhập và thao tác trong cửa hàng. Giá bán và số liệu chính trên trang Tổng quan dùng phông chữ của trang.
- Trên Windows, trình khởi động kiểm tra riêng từng tiến trình đã lưu, bỏ qua PID được dùng lại và báo đúng tên dịch vụ còn chạy. Studio dùng thử mô tả đúng trợ lý nhận diện từ khóa.
- Trình đọc màn hình đọc rời tên và phần đi kèm trên nút và đường dẫn, ví dụ “Sản phẩm, Cần sửa”.
- API dừng gọn khi còn người mở chat. Trước đây nó chờ các kết nối đó tự đóng cho tới khi Docker ngắt ngang.
- Danh sách đơn cần xử lý không còn đọc khoản thu và đơn đã hủy của shop khác, nên không chậm đi khi nền tảng có thêm shop. Schema revision 18 thêm một chỉ mục. Khi cập nhật: chạy `db:migrate`.
- Khu quản trị, đơn hàng và thanh toán có lại khoảng cách lề. Trước đây trình duyệt bỏ các dòng CSS dùng token chưa khai báo.
- Nền tối của khu quản trị: chữ báo lỗi và nút phụ đọc được. Ô tìm kiếm không còn cao bất thường trên điện thoại.
- Gỡ hoặc đổi tài khoản của nhân viên thu hồi luôn quyền của tài khoản cũ. Trước đây quyền nằm lại và chặn việc liên kết lại.
- Chủ `happyshop` do `db:claim-store` tạo đăng nhập được ở trang khách nên vào được **Cửa hàng của tôi**. Nếu đã chạy bản cũ của lệnh thì chạy lại một lần.
- Ba nhóm test Web chạy lúc được lúc không.
- Worker phát sự kiện không còn thử gửi sự kiện đơn hàng khi chưa có nơi nhận. Trước đây mỗi sự kiện lỗi tới 20 lần và làm chậm sự kiện sản phẩm.
- Bộ lập chỉ mục AI không còn lặp mãi với sự kiện hỏng. Sự kiện đó vào hàng cách ly. Sản phẩm bị ẩn cũng rời khỏi chỉ mục.
- Khung chat không còn im lặng ngừng nhận tin khi máy chủ ngắt kết nối. Nó tự nối lại, hoặc báo cho khách kèm nút thử lại.

### Security

- Web dùng React Router 7, hết các lỗ hổng chuyển hướng của bản 6. Khi cập nhật: chạy `npm install`.
- Vá 16 thư viện runtime có advisory, gồm `multer`, `ws`, `body-parser`, `zod` và `proxy-addr`. CI kiểm bằng `npm audit`.
- Kết nối Socket.IO bị ngắt trong khoảng 30 giây khi phiên hết hạn hoặc quyền thay đổi. Trước đây kết nối đã mở nhận tin mãi.
- Nâng `axios` lên 1.23 và `resend` lên 6. `resend` 6 không còn kéo theo `domutils` có advisory mức high.
