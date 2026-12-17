# Kịch bản đề xuất cho các module còn lại

Ngày 19/10/2026. Phạm vi: đối chiếu danh sách module người dùng đã rà soát ban đầu, sau các đợt sửa tìm kiếm/chi tiết, tài khoản và Yêu thích–Đánh giá–Giỏ hàng. Đây là backlog để triển khai tiếp; **chưa thực hiện các case trong tài liệu này**.

Kết quả thực hiện và điều chỉnh theo phạm vi đã chốt: [báo cáo triển khai 19/10/2026](remaining-module-implementation-2026-10-19.md). Các trạng thái “chưa xử lý” bên dưới là thời điểm đề xuất ban đầu; dùng báo cáo mới để xác định bằng chứng và phần còn chờ xác nhận.

## Cách đọc và tránh làm lại case đã có

- **Lỗi xác định từ code**: có đường xử lý thiếu cụ thể; vẫn cần test tái hiện trước sửa.
- **Bổ sung kiểm thử hành trình**: đã có chức năng và có thể có test API/service; chưa có bằng chứng kiểm tra đầy đủ chuỗi thao tác UI dưới đây. Không gọi đây là chức năng thiếu, không triển khai lại backend nếu test đã đủ.
- **Chốt nghiệp vụ**: chỉ viết đặc tả sau quyết định của người dùng. Không tự đổi checkout, quyền hay schema.
- P0: tiền/tồn kho/phân quyền; P1: luồng sử dụng chính; P2: trải nghiệm/nội dung. Dữ liệu test dùng database `_test`; mọi timeout phải phân biệt chưa gửi, đã xác nhận và chưa rõ kết quả. Không dùng thông tin khách thật.
- Trước nhận một case: tìm ID/nội dung tương đương trong test, chạy lại test hiện có. Nếu đã bao phủ đúng tiền điều kiện, thao tác và kỳ vọng thì đánh dấu **Đã có**, không tạo bản trùng.

## Đối chiếu toàn bộ module ban đầu

| Module | Trạng thái sau đợt này | Phần còn lại trong tài liệu |
| --- | --- | --- |
| Tìm kiếm, lọc, sắp xếp, phân trang sản phẩm | Đã xử lý các case discovery được duyệt | Không đề xuất lại |
| Chi tiết sản phẩm, ảnh, size, tồn khả dụng | Đã xử lý các case discovery được duyệt | Không đề xuất lại |
| Tài khoản: hồ sơ và đổi mật khẩu | Đã sửa TK01–TK08, có test UI/store/API/MySQL | Không đề xuất lại |
| Yêu thích, đánh giá, giỏ hàng | Triển khai trong đợt hiện tại, có báo cáo riêng | Không đề xuất lại; quyền đánh giá giữ như hiện tại |
| Đăng ký/OTP, đăng nhập/đăng xuất khách và quản trị | Có code/test; chưa hoàn tất audit hành trình bổ sung | AUTH01–04 |
| Trang chủ | TC01–TC06 đã đề xuất nhưng chưa xử lý | Giữ ID TC01–TC06, chi tiết bên dưới |
| Checkout tại chi nhánh, VNPay và voucher khách | Có API/UI và test recovery; chưa audit hết UI biên | PAY01–05 |
| Đơn hàng của tôi/chi tiết | Có code/test; khách hiện không có nút hủy | ORD01–03 |
| Bot và chat hỗ trợ realtime | Có code và test đổi tài khoản/socket | CHAT01–04 |
| Thông báo khách/quản trị | Có cursor/owner/read API và test contract | NOTI01–03 |
| Giới thiệu/liên hệ | Trang nội dung hiện có | INFO01–02 |
| Tổng quan quản trị | Có số liệu/biểu đồ/test mapper | DASH01–03 |
| Quản lý sản phẩm/biến thể/ảnh | SUPER_ADMIN; có CRUD | CAT01–04 |
| Danh mục và kích thước | SUPER_ADMIN; có CRUD | META01–03 |
| Tồn kho/điều chỉnh | Hai vai trò, có giới hạn scope | INV01–03 |
| Yêu cầu kho: tạo/sửa/xóa, duyệt/từ chối | BRANCH_MANAGER tạo; SUPER_ADMIN duyệt | REQ01–04 |
| Phiếu chuyển kho/giao nhận/chênh lệch | Có vòng đời và kiểm quyền theo trạng thái | TRF01–04 |
| Đơn hàng quản trị | Hai vai trò theo scope; hủy do nhân viên thực hiện | AORD01–03 |
| Banner | SUPER_ADMIN; có media cleanup và test rollback | BNR01–03 |
| Voucher quản trị | Danh sách chỉ đọc theo thiết kế | VCH01–02 |
| Chi nhánh và nhân viên trong chi nhánh | SUPER_ADMIN; có liên kết/chuyển/manager | ORG01–04 |
| Vai trò và quyền | SUPER_ADMIN; có API/điều khiển | RBAC01–03 |

Không đưa POS, Google OAuth, giao hàng/COD hoặc CRUD voucher vào danh sách lỗi thiếu: các chức năng này đã bị gỡ/tắt hoặc không thuộc hợp đồng hiện tại. Nếu muốn khôi phục phải có yêu cầu riêng.

## 1. Trang chủ — giữ nguyên các ID đã đề xuất

Nguồn: `apps/web/src/components/Home/Home.tsx`; `apps/web/tests/unit/storefront/home.test.tsx`; báo cáo `home-account-cases-2026-10-19.md`.

**TC01 — phục hồi sau lỗi tải catalog (P1, lỗi xác định từ code).**
Tiền điều kiện: product store `idle`, API catalog trả 503 một lần rồi phục hồi. Thao tác: vào `/`, đợi lỗi, bấm Thử lại; sau đó rời và quay lại trang. Kỳ vọng: phân biệt tải/lỗi/rỗng; có retry thực sự gọi API; không gửi nhiều request khi bấm lặp; thành công hiển thị sản phẩm, không mắc ở `failed`. Bằng chứng cần có: test container với Redux/service thật và response điều khiển được. Hiện Home chỉ fetch ở `idle`, HomeView chưa có retry.

**TC02 — ba lối vào bộ sưu tập (P2, chốt nghiệp vụ).**
Tiền điều kiện: có sản phẩm mới, nổi bật, giảm giá nhưng tên không chứa các từ “hàng mới”, “nổi bật”, “ưu đãi”. Thao tác: bấm từng CTA rồi tải lại/Back. Kỳ vọng sau khi chốt tiêu chí: đúng tập sản phẩm và bộ lọc phản ánh trên URL; không dùng từ khóa tìm tên để giả lập phân loại. Hiện CTA chỉ gửi chuỗi `search`. Cần quyết định dữ liệu/tiêu chí “mới”, “nổi bật”, “ưu đãi” trước code.

**TC03 — nhãn Mới và “dành cho bạn” (P2, chốt nghiệp vụ).**
Tiền điều kiện: hai khách có lịch sử khác nhau; AI thành công/lỗi; catalog có sản phẩm cũ ở đầu danh sách. Thao tác: đăng nhập mỗi khách, xem trang chủ, đăng xuất và xem khách vãng lai. Kỳ vọng sau khi chốt: nhãn Mới dựa tiêu chí thời gian đã định; recommendation lấy đúng khách; lỗi AI có fallback rõ; không lộ gợi ý phiên cũ. Hiện lấy tám sản phẩm đầu, nhãn Mới dựa vị trí. Có thể chọn đổi tên thành “Sản phẩm nổi bật” nếu không triển khai cá nhân hóa.

**TC04 — newsletter (P2, chốt nghiệp vụ).**
Tiền điều kiện: email mới, email đã đăng ký, dịch vụ gửi lỗi. Thao tác: nhập email, submit hai lần, reload; thực hiện hủy đăng ký nếu quyết định xây tính năng. Kỳ vọng: chỉ báo đăng ký thành công khi lưu/xác nhận thật; xử lý trùng và retry an toàn; quy trình hủy và mục đích sử dụng email được xác định. Hiện UI nói rõ chưa gửi server; không coi là đã có backend newsletter.

**TC05 — banner fallback (P2, bổ sung kiểm thử hành trình).**
Tiền điều kiện: API rỗng, 503, media URL 404, target không hợp lệ. Thao tác: mở trang trong từng điều kiện, bấm CTA bằng chuột và bàn phím. Kỳ vọng: hero mặc định/placeholder vẫn dùng được, link an toàn, không vòng lặp tải ảnh hỏng, không có `<img src="">`. Có code fallback; bổ sung test container/ảnh lỗi thay vì viết lại.

**TC06 — catalog rỗng và mobile (P2, bổ sung kiểm thử hành trình).**
Tiền điều kiện: API trả danh sách rỗng hợp lệ, viewport 375px. Thao tác: vào trang, mở menu/tìm kiếm, chọn CTA. Kỳ vọng: trạng thái không có sản phẩm, CTA vẫn dùng được, không hiển thị lỗi mạng hoặc tràn ngang; focus không bị mất.

## 2. Đăng ký, OTP và phiên đăng nhập

Nguồn: `Register/Register.tsx`, `Login/Login.tsx`, `Navigation/Nav.tsx`, `middlewares/axiosConfig.ts`, `registerOtp.test.tsx`, `registerRecaptcha.test.tsx`, `commerce/loginPage.test.tsx`; API `identity-access`. Các case đăng ký thành công, OTP sai, sửa dữ liệu, mật khẩu ngắn và registration retry đã có test; không lặp lại.

| ID / loại | Tiền điều kiện | Thao tác cụ thể | Kỳ vọng và cách xác minh |
| --- | --- | --- | --- |
| AUTH01 · P1 · kiểm thử hành trình | OTP cũ sắp hết hạn, có thể resend | Gửi lại OTP; gửi mã cũ rồi mã mới; thử mã mới ở tab thứ hai; refresh ở bước OTP | Mã/token được dùng theo đúng TTL và one-time policy; không tạo hai account; UI có đường quay lại và lỗi rõ. Điều khiển thời gian, kiểm account/customer trong MySQL; không gọi email thật |
| AUTH02 · P1 · kiểm thử hành trình | Hai tab cùng email/username chưa đăng ký | Cả hai hoàn tất OTP rồi đăng ký gần đồng thời | Một account/customer hợp lệ; tab thua báo conflict, giữ thông tin cần sửa; không khóa token vĩnh viễn sau lỗi retryable. Đối chiếu các test uniqueness/token claim đã có trước bổ sung UI |
| AUTH03 · P0 · kiểm thử hành trình | Khách và admin đều đăng nhập trên cùng trình duyệt | Làm hết hạn token khách khi admin đang dùng; sau đó đảo lại; giữ request cũ rồi login tài khoản mới | Chỉ phiên bị 401 bị xóa; không logout nhầm scope; response cũ không ghi đè dữ liệu phiên mới. Đã có epoch/interceptor tests, còn kiểm toàn chuỗi điều hướng và thông báo UI |
| AUTH04 · P1 · kiểm thử hành trình | Logout trả timeout hoặc 503 | Bấm Đăng xuất liên tiếp, chuyển trang, thử lại; mở lại route được bảo vệ | Không thông báo logout thành công khi chưa xử lý xong; không gửi lặp ngoài ý muốn; hành vi token/cookie nhất quán. Chốt riêng nếu muốn “đăng xuất trên mọi thiết bị”; chưa coi đó là tính năng hiện có |

## 3. Checkout, VNPay và voucher phía khách

Nguồn: `PaymentPage/PaymentPage.tsx`, `PaymentStatusPage/PaymentStatus.tsx`, `utils/checkoutRecovery.ts`, `services/paymentService.ts`; test `commerce/paymentPage.test.tsx`, `checkoutRecovery*`; API test `databaseV2OnlinePickupCheckout`, `databaseV2PaymentAttempt`, `databaseV2PaidHoldLifecycle`, `databaseV2VoucherClaim`. Pickup/VNPay, idempotency và recovery đã có; không đề xuất lại từ đầu.

| ID / loại | Tiền điều kiện | Thao tác cụ thể | Kỳ vọng và cách xác minh |
| --- | --- | --- | --- |
| PAY01 · P0 · lỗi xác định từ code | Giá `0.1001` hoặc `999999999999999.9999`, quantity 3 | Từ giỏ sang checkout, so tạm tính UI với đơn đã tạo | Không mất phần lẻ/precision; cùng arithmetic DECIMAL với giỏ và giá server. Hiện PaymentPage còn `Number(price)` và formatter làm tròn VND. Sửa riêng module checkout, không coi GH07 đã sửa cả checkout |
| PAY02 · P1 · kiểm thử hành trình | Tải điểm nhận/capabilities bị 503 một lần | Mở checkout, chờ lỗi, phục hồi API, thử lại mà không mất tên/phone/voucher | Có retry tương ứng; chỉ cho đặt khi capabilities/điểm nhận đã xác định; không tạo đơn khi trạng thái chưa rõ. Hiện cần audit UI retry cho các effect chỉ chạy khi mount |
| PAY03 · P0 · kiểm thử hành trình | Size tồn 1 tại điểm nhận, hai khách cùng muốn mua 1 | Submit đồng thời; khách thua chọn điểm khác; lặp khi hold hết hạn nhưng worker chưa release | Không oversell; UI nêu thiếu hàng theo điểm nhận, giữ draft; không coi hold hết hạn là tồn trống trước release. Backend đã có reservation tests; kiểm UI với kết quả conflict thật |
| PAY04 · P0 · kiểm thử hành trình | Đơn đã tạo nhưng mất response/redirect; recovery đã lưu | Reload, bấm tiếp tục, Back từ VNPay, mở hai tab, callback/IPN tới nhiều lần hoặc sai thứ tự | Tiếp tục cùng order/payment intent theo key; không tạo đơn/charge/claim voucher mới; trạng thái chỉ theo API server. Đã có recovery và payment backend tests; thêm hành trình browser với provider giả lập, không phát sinh thanh toán thật |
| PAY05 · P0 · kiểm thử hành trình | Voucher hết hạn/đủ mức tối thiểu sát biên/chỉ còn một lượt | Đổi giỏ sau nhập mã; hai khách submit cùng lúc; hủy hoặc thanh toán thất bại rồi kiểm claim | Server quyết định discount chính xác, không vượt giới hạn; thông báo UI đúng nguyên nhân; draft được giữ; claim/release theo policy hiện có. Đối chiếu test claim hiện tại trước viết bổ sung |

## 4. Đơn hàng của khách

Nguồn: `OrdersPage`, `OrderDetailsPage`, `store/slices/orderSlice.ts`; test `ordersPage.test.tsx`, `orderDetailsPage.test.tsx`, `orderState.test.ts`, API `databaseV2OrderQuery`. **UI khách hiện không cung cấp hủy đơn**; việc thêm quyền hủy khách là quyết định mới, không nằm trong sửa lỗi.

| ID / loại | Tiền điều kiện | Thao tác cụ thể | Kỳ vọng và cách xác minh |
| --- | --- | --- | --- |
| ORD01 · P0 · kiểm thử hành trình | A có đơn riêng, B đang đăng nhập | B nhập URL chi tiết đơn A; sửa userId trong URL danh sách; thử ID không tồn tại/ID BIGINT lớn | Không lộ tên/phone/items/tiền của A; lỗi quyền/không tồn tại an toàn; danh sách vẫn theo phiên B. Owner backend đã có, cần kiểm hành trình router/UI |
| ORD02 · P1 · kiểm thử hành trình | Trên 100 đơn, nhiều trạng thái, page sau bị lỗi | Lọc trạng thái, mở chi tiết, Back; cho request cũ trả muộn; retry trang lỗi | Không hiển thị danh sách thiếu như đầy đủ; không trộn order giữa phiên; loading/error/empty đúng; bộ lọc quay lại có hành vi nhất quán. Đối chiếu pagination service tests |
| ORD03 · P1 · kiểm thử hành trình | Đang xem đơn PENDING, admin đổi trạng thái trong tab khác | Làm mới chi tiết; quay lại từ payment-status; mở đơn có ảnh sản phẩm hỏng | Trạng thái/tiền lấy server, ảnh có fallback; không xuất hiện thao tác staff-only; phân biệt order status, fulfillment và payment status. Có test không có nút hủy khách; giữ nguyên |

## 5. Bot và chat hỗ trợ realtime

Nguồn: `ChatBot/Bot.tsx`, `ChatRealTime/ChatRealTime.tsx`, `chatRealtimeSocket.test.tsx`, `chatAccountSwitch.test.tsx`; API `communication-ai` và `databaseV2Conversation*`. Đổi account và bỏ qua response/socket cũ đã có test, không đề xuất lại.

| ID / loại | Tiền điều kiện | Thao tác cụ thể | Kỳ vọng và cách xác minh |
| --- | --- | --- | --- |
| CHAT01 · P1 · kiểm thử hành trình | AI timeout/503, có lịch sử chat | Gửi tin, ngắt response, thử lại và chuyển nhân viên | Không mất draft/lịch sử; không báo bot đã trả lời khi chưa có; retry không nhân đôi tin đã lưu; API là cổng duy nhất tới AI. Dùng provider giả lập, so message/client key trong DB |
| CHAT02 · P0 · kiểm thử hành trình | Nhân viên A/B cùng nhận một hội thoại, nhân viên C khác branch | Đồng thời claim/handoff/gửi tin; C thử room và REST detail | Chỉ người có quyền được đọc/gửi/nhận; claim thắng một lần theo state machine; không rò nội dung giữa branch. Socket auth và service tests không thay thế thao tác UI hai vai trò |
| CHAT03 · P1 · kiểm thử hành trình | Tin đã lưu nhưng socket acknowledgement mất | Reconnect, tải lịch sử, nhận lại event cũ rồi event mới | Một message xuất hiện một lần; thứ tự ổn định theo server; không tự gửi lại nội dung chưa rõ kết quả. Kiểm cả tải lịch sử lẫn live event |
| CHAT04 · P2 · kiểm thử hành trình | Nội dung tiếng Việt, emoji, chuỗi dài và HTML/script dưới dạng text | Gửi, tải lại lịch sử, mở widget trên mobile bằng bàn phím | Nội dung được escape, giới hạn độ dài rõ, không vỡ layout; focus và đóng/mở widget dùng được; không tự chạy HTML |

## 6. Thông báo khách và quản trị

Nguồn: `NotificationInbox`, `services/notificationService.ts`, `notificationReadiness.test.ts`, API `databaseV2Notification`. Cursor cặp timestamp/ID và owner đã có test; bổ sung hành trình UI.

| ID / loại | Tiền điều kiện | Thao tác cụ thể | Kỳ vọng và cách xác minh |
| --- | --- | --- | --- |
| NOTI01 · P1 · kiểm thử hành trình | Hai trang có timestamp trùng, có thông báo mới chèn giữa lúc đọc | Tải cũ hơn, đóng/mở modal, tải tiếp | Không mất/trùng hàng, cursor dùng cả timestamp/ID; refresh bắt đầu trang đầu; không coi lỗi trang sau là hết dữ liệu |
| NOTI02 · P1 · kiểm thử hành trình | Mark-read commit nhưng response mất | Bấm đọc, nhận timeout, tải lại rồi bấm lại | Dữ liệu đã đọc được khôi phục từ server; không tăng/giảm unread count sai; retry an toàn, lỗi không biến thành thành công giả |
| NOTI03 · P0 · kiểm thử hành trình | Cùng browser có customer/admin, modal đang mở | Đổi scope/đăng xuất/đăng nhập khách khác khi request pending | Không hiện thông báo của phiên cũ; không dùng nhầm token admin/customer; direct ID của người khác bị từ chối. Giữ DB-derived ownership hiện có |

## 7. Giới thiệu và liên hệ

Nguồn: `pages/AboutPage`, `pages/ContactPage/ContactPage.tsx`. Contact hiện là nội dung và link email/điện thoại, không có form gửi server.

**INFO01 (P2, kiểm thử nội dung/hành trình):** mở trang trên 375px và 1280px, Tab qua các link, kích hoạt mailto/tel và Xem sản phẩm. Kỳ vọng link đúng đích, heading/focus rõ, không tràn ngang, không tuyên bố đã gửi yêu cầu. Không thực sự gửi email/gọi điện trong test.

**INFO02 (P2, chốt nội dung):** đối chiếu email, số điện thoại, giờ hỗ trợ và lời hứa phản hồi với thông tin chủ shop xác nhận. Kỳ vọng dùng dữ liệu đã duyệt. Nếu muốn form liên hệ/lưu ticket thì đó là tính năng mới cần thống nhất nơi tiếp nhận, chống spam và phản hồi.

## 8. Dashboard quản trị

Nguồn: `pages/AdminPage/AdminPage.tsx`, `dashboard-mappers.ts`, `dashboardMappers.test.ts`, `dashboardView.test.tsx`. Tổng hợp DECIMAL và tháng đã có test; không viết lại phép tính.

| ID / loại | Tiền điều kiện | Thao tác cụ thể | Kỳ vọng và cách xác minh |
| --- | --- | --- | --- |
| DASH01 · P0 · kiểm thử hành trình | Branch A/B có doanh thu khác nhau; BRANCH_MANAGER A | Vào Tổng quan, đổi URL/query branch; so với SUPER_ADMIN | KPIs/recent orders đúng scope DB, không lộ B; menu ẩn không phải bằng chứng đủ, kiểm response HTTP |
| DASH02 · P1 · kiểm thử hành trình | Một endpoint thành công, một endpoint lỗi; sau đó phục hồi | Mở dashboard, retry; đổi tab khi đang chờ | Không coi dữ liệu một phần là tổng đầy đủ; retry cập nhật nhất quán; không chớp dữ liệu phiên cũ |
| DASH03 · P1 · kiểm thử hành trình | Đơn sát ranh giới tháng UTC/VN, cancelled/refunded và số tiền lớn | So dashboard, biểu đồ và bảng gần đây qua cùng tập fixture | Cùng định nghĩa doanh thu và múi giờ đã chốt; bản biểu đồ có dữ liệu đọc được; không làm tròn trước tổng. Nếu refund chưa có định nghĩa KPI, chốt trước khi đổi mapper |

## 9. Quản lý sản phẩm, biến thể và ảnh

Nguồn: `ManageProducts/Products.tsx`, `services/productService.ts`, API `catalog-product-command`, `catalog-product-media`; `manageProducts.test.ts` hiện kiểm payload, API đã có rollback/outbox tests.

| ID / loại | Tiền điều kiện | Thao tác cụ thể | Kỳ vọng và cách xác minh |
| --- | --- | --- | --- |
| CAT01 · P1 · kiểm thử hành trình | Tạo product metadata thành công; tạo variant hoặc upload ảnh thất bại | Submit đủ form; lỗi ở từng bước; retry, kiểm danh sách và DB | UI nêu rõ kết quả cuối/khả năng rollback; không tạo duplicate product khi retry; không bỏ sót product đã tạo mà chưa đủ bước. Dịch vụ hiện nhiều request và có compensation khi create |
| CAT02 · P1 · kiểm thử hành trình | Edit metadata thành công; sync size hoặc replace image thất bại | Đổi tên/size/ảnh cùng lúc, gây lỗi bước hai/ba, mở lại detail | Không báo đã lưu toàn bộ; phần đã lưu được phản ánh rõ, draft phần lỗi giữ lại; retry không xóa size/ảnh ngoài ý muốn. Không tự giả định chuỗi request là một transaction |
| CAT03 · P0 · kiểm thử hành trình | Product/variant có cart và order lịch sử | Ngừng bán/xóa variant; xem detail/cart/checkout và order cũ | Catalog không còn bán; cart cảnh báo; checkout từ chối; lịch sử giữ tên/giá snapshot. Có server validation; cần hành trình liên module |
| CAT04 · P0 · kiểm thử hành trình | SUPER_ADMIN/BRANCH_MANAGER; media không hợp lệ | Manager gọi thẳng create/update/delete/upload; admin thử giả MIME, quá size và ảnh hợp lệ | API chặn sai quyền và file sai; không tạo asset mồ côi; lỗi UI giữ dữ liệu. Không gọi Cloudinary thật; reuse provider fake/cleanup tests |

## 10. Danh mục và kích thước

Nguồn: `CategoryPage`, `SizePage`, test `categoryPage.test.ts`, `sizePage.test.ts`; API `catalog-category`, `catalog-size`.

| ID / loại | Tiền điều kiện | Thao tác cụ thể | Kỳ vọng và cách xác minh |
| --- | --- | --- | --- |
| META01 · P1 · kiểm thử hành trình | Hai admin thêm tên/mã trùng theo quy tắc hiện có | Submit gần đồng thời; bấm lại khi 409 | Không tạo dữ liệu trùng; lỗi hiện trong form, giữ input, không đóng modal như thành công |
| META02 · P0 · kiểm thử hành trình | Danh mục/size đang được product/variant sử dụng | Bấm xóa; resource bị đổi ở tab khác trước xác nhận | Áp dụng đúng policy tham chiếu; không hỏng product/order; refresh danh sách khi resource không còn. Không tự chuyển từ restrict sang cascade |
| META03 · P1 · kiểm thử hành trình | Form mở, API save/delete chậm hoặc lỗi | Bấm liên tiếp, Escape, mở resource B trước response A | Chỉ một mutation có chủ đích; không đóng/reset form B do response A; retry giữ giá trị. Kiểm keyboard/focus modal |

## 11. Tồn kho và điều chỉnh

Nguồn: `InventoryPage`, `inventorySlice`, API `inventory-transfer`; test `inventoryPage.test.ts`, `databaseV2InventoryAdjustment`, `databaseV2InventoryReservation`, `databaseV2InventoryBalanceQuery`. Physical/reserved/available đã có test; không tính lại theo tổng toàn hệ thống.

| ID / loại | Tiền điều kiện | Thao tác cụ thể | Kỳ vọng và cách xác minh |
| --- | --- | --- | --- |
| INV01 · P0 · kiểm thử hành trình | Branch A/B; manager chỉ có A | Đổi branch/filter trên UI và gọi trực tiếp balance/adjust của B | Scope DB chặn B; không chỉ ẩn selector; số hiển thị đúng physical/reserved/available của A |
| INV02 · P0 · kiểm thử hành trình | Đang có hold/transfer reservation; điều chỉnh giảm sát available | Admin submit giảm trong lúc checkout giữ hàng; retry response mất | Không tạo available âm/đụng phần đã giữ; một inventory movement cho một lệnh theo idempotency policy hiện có; conflict rõ và refresh UI |
| INV03 · P1 · kiểm thử hành trình | Load A chậm, B nhanh; hàng bị ngừng bán giữa lúc mở form | Đổi lọc nhanh, chỉnh quantity/note rồi lưu | Response A không thay B; cảnh báo variant không còn hợp lệ; không reset draft khi lỗi; history ghi actor/branch/note đúng |

## 12. Yêu cầu kho và duyệt yêu cầu

Nguồn: `StockRequestPage`, `StockRequestCreatePage`, `StockRequestAdminPage`; test `stockRequestLifecycle.test.tsx` đã có cancelled/fulfilled chỉ đọc; API `databaseV2StockRequest`.

| ID / loại | Tiền điều kiện | Thao tác cụ thể | Kỳ vọng và cách xác minh |
| --- | --- | --- | --- |
| REQ01 · P1 · kiểm thử hành trình | Manager tạo nhiều dòng, có variant trùng/quantity 0, lẻ hoặc rất lớn | Submit từng fixture, rồi submit request hợp lệ và gây timeout | Validation theo DTO; tránh request duplicate khi retry chưa rõ kết quả; branch/requester lấy từ phiên, không tin browser |
| REQ02 · P0 · kiểm thử hành trình | Request pending mở trong hai tab | Tab admin duyệt trong lúc manager sửa/xóa; cho response đảo thứ tự | Chỉ transition hợp lệ thắng; tab thua báo đã đổi trạng thái và reload; không sửa/xóa request đã duyệt; history không có mutation sai |
| REQ03 · P0 · kiểm thử hành trình | Hai super admin cùng duyệt, tồn nguồn không đủ cho cả yêu cầu | Duyệt đồng thời, thử lại sau mất response | Không tạo hai phiếu/giữ hàng trùng; không vượt tồn; đúng kết quả approval theo policy hiện có. Đã có transaction/reservation tests, thêm UI conflict |
| REQ04 · P1 · kiểm thử hành trình | Request thuộc A, manager B biết ID; lý do từ chối rỗng/quá dài | B xem/sửa/xóa trực tiếp; admin từ chối rồi mở lại history | B bị chặn; lý do hợp lệ được lưu nguyên nghĩa; thiếu lý do báo đúng field; không thành công giả khi reload lỗi |

## 13. Phiếu chuyển kho và chênh lệch giao nhận

Nguồn: `TransferReceiptPage`, `admin/TransferLifecycleActions.tsx`, test `transferLifecycleActions.test.tsx`, `transferLifecycleReadiness.test.ts`; API `databaseV2TransferApproval`, `databaseV2TransferReservation`. Đã có kiểm receiving branch và khác người lập biên bản; kiểm hành trình tiếp theo.

| ID / loại | Tiền điều kiện | Thao tác cụ thể | Kỳ vọng và cách xác minh |
| --- | --- | --- | --- |
| TRF01 · P0 · kiểm thử hành trình | Phiếu approved; hai tab cùng bấm xuất | Dispatch song song, mất ack ở tab thắng, reload cả hai | Trừ kho nguồn/chuyển reservation đúng một lần; trạng thái in_transit; tab cũ không cho xuất lại. Audit một transition hữu hiệu |
| TRF02 · P0 · kiểm thử hành trình | Phiếu in_transit có dòng gửi 10 | Nhập nhận 8/thiếu 1/hỏng 1; thử tổng 9, số âm, lẻ; submit và reload | Tổng nhận+thiếu+hỏng phải bằng gửi theo từng dòng; số nguyên không âm; có biên bản khi lệch; chưa tự cộng kho nhận trước phê duyệt |
| TRF03 · P0 · kiểm thử hành trình | Biên bản do admin A lập, admin B đủ quyền | A thử tự duyệt qua UI và direct HTTP; B duyệt hai lần đồng thời | A bị chặn cả API; B được duyệt theo state machine; chỉ nhập kho tốt và ghi loss đúng một lần. Đối chiếu history/ledger thực |
| TRF04 · P1 · kiểm thử hành trình | Phiếu bị hủy/từ chối/hoàn tất ở tab khác | Mở modal cũ, gửi lệnh không còn hợp lệ; lỗi load detail rồi retry | Conflict rõ, không lộ nút không hợp lệ sau refresh; ghi chú giữ khi lỗi; stock không đổi thêm; manager bên thứ ba không xem/nhận phiếu |

## 14. Đơn hàng quản trị

Nguồn: `ManageOrders/ManageOrders.tsx`, `manageOrders.test.ts`, API order/fulfillment/payment. Các transition đã được giới hạn theo service hiện tại.

| ID / loại | Tiền điều kiện | Thao tác cụ thể | Kỳ vọng và cách xác minh |
| --- | --- | --- | --- |
| AORD01 · P0 · kiểm thử hành trình | Đơn của branch A; manager B | B mở direct ID, đổi query/filter, gọi update/cancel | Không đọc/sửa ngoài scope; UI và API cùng giới hạn; SUPER_ADMIN dùng quyền global đúng |
| AORD02 · P0 · kiểm thử hành trình | PENDING, payment callback đến đồng thời với lệnh hủy | Hủy/confirm ở hai tab; cho callback thành công tới muộn; refresh order/payment | State machine bảo toàn tiền/hold/voucher; không tự coi đã refund khi chỉ hủy đơn; UI hiển thị trạng thái xử lý thực tế. Nếu policy refund thủ công chưa có, nêu rõ thay vì tự bổ sung |
| AORD03 · P1 · kiểm thử hành trình | Đơn CONFIRMED, một staff khác vừa hoàn tất | Tab cũ update trạng thái, timeout và retry; đóng/mở modal sang đơn B | Không chuyển lùi trạng thái; không cập nhật modal B bằng kết quả A; lỗi giữ form; refresh lại đúng đơn |

## 15. Banner

Nguồn: `ManageBanners`, `bannerService`, `manageBanners.test.ts`; API `databaseV2CatalogBannerMedia`, `databaseV2T28Http` đã kiểm media rollback, cleanup và mất commit acknowledgement.

| ID / loại | Tiền điều kiện | Thao tác cụ thể | Kỳ vọng và cách xác minh |
| --- | --- | --- | --- |
| BNR01 · P1 · kiểm thử hành trình | Edit metadata và ảnh; provider lỗi/timeout | Submit, xem thông báo, mở lại banner; thử lại | Không báo toàn bộ thành công khi chưa xác nhận; giữ ảnh cũ nếu rollback, không xóa asset đã commit; UI phản ánh kết quả server. Reuse provider fake và DB tests |
| BNR02 · P0 · kiểm thử hành trình | URL `javascript:`, `//host`, đường dẫn nội bộ, HTTPS hợp lệ | Lưu banner với từng URL, mở homepage và bấm CTA | URL nguy hiểm bị loại/chặn; điều hướng theo policy storefront hiện tại. Website ngoài có được phép mở từ Home hay chỉ fallback nội bộ cần chốt; không đổi policy âm thầm |
| BNR03 · P1 · kiểm thử hành trình | Hai admin sửa/xóa cùng banner, ảnh preview bị 404 | Xác nhận từ modal cũ, chuyển banner khác, nhận response muộn | Lỗi 404/conflict rõ, không đóng modal mới, không giữ preview hỏng; danh sách active không hiện banner đã xóa |

## 16. Voucher quản trị — chỉ đọc

Nguồn: `VoucherPage/Voucher.tsx`, `voucherService`, `voucherPage.test.ts`. Không đề xuất nút CRUD khi backend/read-only policy chưa được thay đổi.

**VCH01 (P1, kiểm thử hành trình):** tạo fixture trên 100 voucher, percent/fixed, cap null, quantity null/0, expiry sát nửa đêm; mở, tìm kiếm, lọc và tải lại. Kỳ vọng không mất trang, không hiểu null là 0, giá/phần trăm chính xác, trạng thái hết hạn theo múi giờ thống nhất. Test formatter đã có; kiểm thêm trình tự UI/service.

**VCH02 (P0, kiểm thử quyền):** BRANCH_MANAGER truy cập tab/query/direct API danh sách global; SUPER_ADMIN gặp API 503 rồi retry. Kỳ vọng chặn scope không có quyền, có đường phục hồi UI, không xuất hiện thao tác lưu/xóa không được hỗ trợ. CRUD voucher nếu muốn là yêu cầu mới.

## 17. Chi nhánh và nhân viên

Nguồn: `BranchManagerPage`, `BranchDetail`, `employeeSlice`, `employeeService`; test `branchManager.test.tsx`, `branchDetail.test.ts`, `employeeV2Contract.test.ts`; API `databaseV2Branch`, `databaseV2Employee`.

| ID / loại | Tiền điều kiện | Thao tác cụ thể | Kỳ vọng và cách xác minh |
| --- | --- | --- | --- |
| ORG01 · P1 · kiểm thử hành trình | Chi nhánh đã có mã bất biến, contact nullable | Chỉ đổi tên/phone, lưu lỗi rồi sửa lại, reload; sửa mã qua HTTP | Giữ quy tắc mã bất biến, nullable không thành chuỗi rỗng sai; lỗi inline, giữ input; đọc lại đúng. Payload/400 branch đã có test, không viết lại |
| ORG02 · P0 · kiểm thử hành trình | Nhân viên đang liên kết account/branch A | Hai admin đồng thời link account, chuyển sang B hoặc gán manager | Ràng buộc liên kết/manager theo service; không hai kết quả mâu thuẫn; quyền phiên sau chuyển được DB đánh giá lại, token cũ không giữ scope A trái phép |
| ORG03 · P0 · kiểm thử hành trình | Nhân viên/manager đang có nghiệp vụ đang mở | Vô hiệu hóa/xóa hoặc đổi chi nhánh, sau đó thao tác lại bằng token cũ | Áp dụng dependency/role policy hiện có; không mất lịch sử order/stock/chat; phiên mất quyền nhận lỗi rõ. Không tự cascade hay cho bỏ manager cuối nếu policy chưa cho |
| ORG04 · P1 · kiểm thử hành trình | Modal nhân viên A đang lưu chậm | Chuyển chi nhánh, mở nhân viên B, cho response A về cuối; thử double submit | Không ghi vào B hoặc đóng/reset form B; single-flight; list employee đúng branch. Test UI có API adapter điều khiển được |

## 18. Vai trò và quyền

Nguồn: `pages/RolePage/Role.tsx`, `AdminShell/adminNavigation.ts`, `identity-access` role management và `databaseV2RoleManagement`. Menu theo vai trò đã có test; kiểm quyền tại API vẫn bắt buộc.

| ID / loại | Tiền điều kiện | Thao tác cụ thể | Kỳ vọng và cách xác minh |
| --- | --- | --- | --- |
| RBAC01 · P0 · kiểm thử hành trình | Manager biết URL tab global/API gán role | Truy cập thẳng tab roles, sửa body scope/permission, dùng JWT có role hint giả | API chỉ tin grants DB; chặn vượt quyền; menu ẩn là UX bổ trợ; không tiết lộ cấu hình nhạy cảm |
| RBAC02 · P0 · kiểm thử hành trình | Super admin A/B cùng sửa một role; role đang được dùng | Đổi permissions, xóa role đang gán; thử sửa role hệ thống và quyền tự nâng | Theo protected-role/reference policy hiện có; không cấp quyền một phần hay xóa grant ngoài ý muốn. Nếu cần đổi policy “admin cuối cùng”, phải chốt riêng |
| RBAC03 · P0 · kiểm thử hành trình | Một tài khoản đang mở form nghiệp vụ được cấp quyền | Admin khác thu hồi grant; tài khoản cũ submit và refresh menu | Lệnh sau thu hồi bị chặn theo DB, không tiếp tục dựa JWT cache; UI giải thích mất quyền; request cũ không phục hồi quyền sau logout/login |

## Thứ tự đề xuất xử lý tiếp và tiêu chí hoàn tất

1. **Đợt 1:** TC01, TC05–06; PAY01–03; AUTH03; ORD01. Chỉ TC01/PAY01 đang có thiếu sót code cụ thể đã chỉ ra; các case còn lại bắt đầu bằng đối chiếu test và tái hiện.
2. **Đợt 2:** PAY04–05, AORD01–03, INV01–03, REQ01–04, TRF01–04. Chạy MySQL/Redis thật, assert ledger/hold/voucher, không chỉ mock nút bấm.
3. **Đợt 3:** CAT/META/BNR, ORG/RBAC, CHAT/NOTI, DASH, ORD02–03, AUTH01–02/04, VCH và INFO.
4. **Nghiệp vụ chờ quyết định:** TC02–04; thông tin liên hệ thực; quyền khách hủy đơn; CRUD voucher; chính sách refund/KPI hoặc quy tắc quản trị mới nếu muốn thay đổi. Không ghép các mở rộng này vào sửa bug mặc định.

Một case chỉ hoàn tất khi có: ID → test hoặc bằng chứng “đã có” cụ thể → kết quả tái hiện trước sửa nếu là lỗi → thay đổi nhỏ được duyệt → test sau sửa → hồi quy liên module → ghi hạn chế provider/browser. Với tiền và tồn kho, phải so dữ liệu lưu thật; với giao diện, có assertion trạng thái và không mất draft; với quyền, có kiểm trực tiếp HTTP và context DB.
