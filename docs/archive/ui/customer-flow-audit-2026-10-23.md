# Kiểm thử các luồng customer — 2026-10-23

Theo dõi bản sửa đã được duyệt và kết quả kiểm tra sau audit tại [báo cáo sửa lỗi customer](customer-audit-fixes-2026-10-24.md). Nội dung dưới đây giữ nguyên bằng chứng của bản trước sửa.

Kết quả: **10 lỗi có bằng chứng tái hiện**, **2 luồng sử dụng hợp lệ còn thiếu**, và một chức năng khôi phục mật khẩu đã được chủ động để sang giai đoạn sau. Đây là báo cáo kiểm thử theo yêu cầu “đóng vai người dùng… có gì thì liệt kê ra để xử lý”; chưa sửa các lỗi mới trong báo cáo này.

Kiểm thử kết hợp thao tác trên ứng dụng React thật, API/MySQL local ở các thao tác đọc, các bộ test hiện có và test tái hiện bổ sung dùng component/service thật với giả lập tại ranh giới HTTP, persistence hoặc nhà cung cấp. Không đồng nhất test giả lập với giao dịch thật trên hệ thống thanh toán.

## Danh sách ưu tiên

P1: cần xử lý sớm vì sai ngữ nghĩa bảo mật hoặc chặn hoàn tất mua hàng. P2: lỗi chức năng, dữ liệu hoặc ngữ cảnh sử dụng.

| Mã | Mức | Tình huống và lỗi xác nhận |
| --- | --- | --- |
| ID-A01 | P1 | Mật khẩu dài được chấp nhận nhưng bcrypt chỉ so sánh 72 byte đầu; thay phần đuôi vẫn đăng nhập được hoặc không đổi được mật khẩu. |
| COM01 | P1 | Thanh toán đã được máy chủ xác nhận thất bại nhưng nút thử lại tiếp tục dùng khóa của lần thất bại, luôn nhận lỗi 409. |
| COM02 | P1 | Voucher hợp lệ giảm tổng đơn về 0đ nhưng checkout vẫn gọi VNPay, rồi báo chưa hoàn tất thanh toán. |
| COM04 | P1 | Tiếp tục lần thanh toán pending sau khi URL hết hạn vẫn nhận một URL đã hết hạn dưới dạng phản hồi thành công. |
| ID-A02 | P2 | Đăng ký nhận số điện thoại chỉ gồm chữ, trong khi trang sửa hồ sơ từ chối cùng dữ liệu. |
| ID-A03 | P2 | Khách chuyển từ đăng nhập sang tạo tài khoản rồi đăng nhập xong bị đưa về trang chủ, mất trang mua hàng ban đầu. |
| COM03 | P2 | Gộp giỏ khách bị từ chối rõ ràng một lần; các lần sau vẫn bị chặn bởi dấu “chưa rõ kết quả”, dù sản phẩm đã hợp lệ. |
| INT01 | P2 | Đóng rồi mở hộp thông báo trong lúc đánh dấu đã đọc khiến phản hồi thành công bị bỏ qua; thông báo vẫn hiện chưa đọc. |
| INT02 | P2 | Phiên đăng nhập hết hạn trên trang công khai nhưng mở lại chatbot vẫn xem được hội thoại của phiên trước. |
| INT03 | P2 | Gửi chat qua HTTP thành công nhưng không phát sự kiện realtime cho tab khác đang mở cùng hội thoại. |

## Bước tái hiện và hướng xử lý

### ID-A01 — Mật khẩu được nhận dài hơn dữ liệu thực sự được kiểm tra

- Điều kiện: mật khẩu nằm trong giới hạn 8–128 ký tự hiện được API nhận, nhưng dài hơn 72 byte.
- Tái hiện: tạo hash cho 72 ký tự `a` nối với `-original`; gọi service đăng nhập bằng cùng 72 ký tự đầu nối với `-different`. Kết quả thực tế là `authenticated`, thay vì `invalid_credentials`. Gọi đổi mật khẩu sang cùng tiền tố nối `-new` trả `password_change_conflict`.
- Test chạy bcrypt và service thật, chỉ giả lập persistence. Hai assertion thất bại đúng ở kết quả nghiệp vụ. Không có tài khoản thật bị thay đổi.
- Ảnh hưởng: hai mật khẩu khác nhau được xem là giống nhau. Ký tự Unicode có thể đạt giới hạn byte trước giới hạn ký tự. Đây không phải kết luận có thể đăng nhập tùy ý: vẫn phải biết đúng 72 byte đầu.
- Hướng xử lý: thống nhất giới hạn được nhận với cơ chế hash; nếu hỗ trợ toàn bộ mật khẩu dài thì cần cơ chế có phiên bản và kế hoạch tương thích tài khoản cũ. Bao phủ đăng ký, đăng nhập, đổi mật khẩu và biên Unicode; không âm thầm thay cách hash tài khoản cũ.
- Nguồn: `apps/api/src/modules/identity-access/interfaces/http/identity-v2.dto.ts:4`, `application/password-hasher.ts:13`, `application/account-password-v2.service.ts:25` trong cùng module.
- Bằng chứng: `customer-audit-identity-api.json`, hai assertion đầu.

### COM01 — Không phục hồi được sau lần thanh toán đã thất bại

- Tái hiện: đơn đã được tạo; callback ghi lần thanh toán là `failed`; quay lại cùng tab và chọn **Tiếp tục thanh toán đơn cũ** nhiều lần.
- Web luôn gửi lại `paymentKey` cũ. Repository lấy đúng bản ghi thất bại đó; request service gán mọi trạng thái khác `pending` thành `payment_in_progress`. Các lần thử đều nhận 409 và không có đường hoàn tất qua nút được cung cấp.
- Test web xác nhận hai lần gửi cùng khóa, chỉ tạo một đơn. Test service xác nhận `failed` bị trả thành “đang xử lý”; `cancelled` cũng được kiểm tra như biến thể dữ liệu giả lập, không phải một callback live đã quan sát.
- Hướng xử lý: đọc trạng thái máy chủ và đưa ra hành động phù hợp. Chỉ tạo lần thanh toán mới khi thất bại đã rõ ràng/đã đối soát và còn đủ điều kiện thanh toán, giữ hàng. Không tự đổi khóa chỉ vì timeout hoặc trạng thái tổng hợp `unpaid`.
- Nguồn: `apps/web/src/components/PaymentPage/PaymentPage.tsx:155`, `apps/api/src/modules/payment/application/vnpay-payment-request-v2.service.ts:49`, `apps/api/src/modules/payment/persistence/vnpay-attempt-v2.repository.ts:60`.

### COM02 — Đơn hợp lệ 0đ bị báo lỗi thanh toán

- Tái hiện: hàng 100.000đ, voucher 100% hợp lệ. Pricing hiện tại cho tổng đơn `0.0000`; spec cho phép đơn 0đ và không tạo payment 0đ.
- Checkout tạo đơn rồi luôn gọi VNPay. Repository trả `order_not_payable` do không còn tiền phải thu; UI hiện **Chưa hoàn tất thanh toán** và tiếp tục cho thử lại VNPay.
- API trạng thái thanh toán thực tế tính đơn không còn số dư là `paid`; đây là trạng thái thu tiền, không có nghĩa đơn đã hoàn tất giao nhận. Trong luồng submit này web không đọc kết quả đó. Nút kiểm tra riêng hiện có không khắc phục việc submit đơn hợp lệ bị báo lỗi.
- Hướng xử lý: sau khi máy chủ xác nhận đơn không còn tiền phải thu, chuyển sang kết quả đặt hàng/chi tiết đơn; không gọi cổng thanh toán cho số tiền 0. Đây là xử lý quy tắc pricing đã tồn tại.
- Nguồn: `apps/web/src/components/PaymentPage/PaymentPage.tsx:144`, `apps/api/src/modules/payment/persistence/vnpay-attempt-v2.repository.ts:76`, `apps/api/src/modules/payment/application/payment-status-v2.service.ts:25`, `.phunglm/specs/database-v2.md:293`.

### COM04 — Link thanh toán hết hạn vẫn được trả về để khách tiếp tục

- Tái hiện: lần thanh toán còn `pending`, khách quay lại sau hơn 15 phút. Repository trả lại lần cũ; gateway ký URL bằng `createdAt` ban đầu.
- Test request service và gateway thật dùng bản ghi giả lập tạo lúc `2026-10-22T00:00Z`. Kết quả vẫn là `redirect`, nhưng `expiresAt` là `2026-10-22T00:15Z`, đã qua ở thời điểm kiểm tra. Không gửi URL giả lập đến nhà cung cấp.
- Hướng xử lý: phát hiện URL cũ đã hết hạn, trả trạng thái trung thực và đường kiểm tra/đối soát an toàn. Không giải phóng hàng hoặc kết luận thanh toán thất bại chỉ dựa trên thời gian của trình duyệt; callback có thể đến muộn.
- Nguồn: `apps/api/src/modules/payment/application/vnpay-payment-request-v2.service.ts:53`, `apps/api/src/infrastructure/payment/vnpay-gateway-v2.ts:101`, `apps/api/src/modules/payment/persistence/vnpay-attempt-v2.repository.ts:60`.

### ID-A02 — Số điện thoại không hợp lệ lọt qua đăng ký

- Tái hiện: nhập các trường đăng ký hợp lệ, số điện thoại `abcdefghij`, bấm đăng ký. UI gọi bước cấp OTP; DTO đăng ký cũng chấp nhận số này. Không gọi OTP thật trong test.
- Web chỉ kiểm tra độ dài 8–20; API chỉ kiểm tra độ dài 8–30. Cùng dữ liệu bị quy tắc sửa hồ sơ từ chối.
- Hướng xử lý: dùng chung quy tắc ký tự/số chữ số và giới hạn nhất quán với hồ sơ. Không mở rộng sang xác minh điện thoại hoặc yêu cầu số điện thoại duy nhất.
- Nguồn: `apps/web/src/components/Register/Register.tsx:137`, `apps/api/src/modules/identity-access/interfaces/http/identity-v2.dto.ts:7` và `:30`.
- Bằng chứng: assertion API thứ ba và assertion web thứ hai trong nhóm identity.

### ID-A03 — Đăng ký giữa hành trình mua làm mất điểm quay lại

- Tái hiện bằng Router, Login, Register, PrivateRoutes thật: khách vào `/payment?source=cart#address` → đăng nhập → tạo tài khoản → hoàn tất OTP/đăng ký giả lập → đăng nhập.
- Kết quả: về `/`; mong đợi trở lại URL checkout ban đầu, gồm query/hash. Đăng nhập trực tiếp bằng tài khoản đã có vẫn giữ ngữ cảnh.
- Nguyên nhân: link sang đăng ký và điều hướng/link quay lại đăng nhập không truyền tiếp return context.
- Hướng xử lý: giữ ngữ cảnh xuyên suốt login/register/back/success và vẫn kiểm tra URL trả về an toàn ở bước đăng nhập cuối.
- Nguồn: `apps/web/src/components/Login/Login.tsx:138`, `apps/web/src/components/Register/Register.tsx:292` và `:755`.
- Bằng chứng: assertion web thứ nhất trong nhóm identity.

### COM03 — Gộp giỏ bị kẹt sau lỗi đã rõ kết quả

- Tái hiện: khách có một sản phẩm trong giỏ local; lúc đăng nhập API gộp giỏ trả 409 do sản phẩm tạm không hợp lệ. Dòng giỏ được giữ lại đúng, nhưng marker trong sessionStorage vẫn là `attempted:true`.
- Cho sản phẩm hợp lệ trở lại rồi gộp tiếp trong cùng tab: đọc giỏ máy chủ rỗng, service ném **Giỏ khách chưa rõ kết quả gộp** trước khi gửi lại POST. Test xác nhận chỉ có một POST tổng cộng dù lần sau đã chuẩn bị phản hồi thành công.
- Lỗi tồn tại khi marker của tab còn được giữ, không phải vĩnh viễn qua mọi trình duyệt/tab.
- Hướng xử lý: phân biệt từ chối nghiệp vụ rõ ràng với mất phản hồi chưa rõ kết quả. Cho phép thử lại sau từ chối rõ ràng, đồng thời giữ bảo vệ chống cộng trùng khi timeout.
- Nguồn: `apps/web/src/services/guestCartMerge.ts:27` và `:33`.

### INT01 — Đóng/mở thông báo làm mất xác nhận đã đọc

- Tái hiện: mở thông báo chưa đọc → đánh dấu đã đọc nhưng trì hoãn PATCH → đóng bằng Escape → mở lại, GET mới đang trả snapshot cũ → PATCH thành công → GET cũ trả `readAt:null`.
- Kết quả: vẫn thấy nút **Đánh dấu đã đọc**. Test mong đợi **Đã đọc** thất bại đúng ở assertion UI. PATCH đã thành công; lỗi là hiển thị phía client đến khi có lần tải mới đúng trạng thái.
- Nguyên nhân: đóng/mở tăng `generation`; xác nhận PATCH của cùng phiên bị bỏ trước khi ghi vào `confirmedReads`.
- Hướng xử lý: tách vòng đời đọc/hiển thị khỏi quyền sở hữu xác nhận mutation; giữ xác nhận của đúng tài khoản khi chỉ đóng hộp thoại, nhưng vẫn loại phản hồi của phiên khác.
- Nguồn: `apps/web/src/components/NotificationInbox/NotificationInbox.tsx:48`, `:55`, `:62`.

### INT02 — Chatbot giữ hội thoại sau khi phiên customer hết hạn

- Tái hiện trên App/Bot thật: user7 đang ở `/products`, gửi một nội dung giả lập và nhận trả lời; phát sự kiện hết phiên customer; store chuyển thành guest; mở lại chatbot.
- Kết quả: vẫn thấy nội dung và trả lời của phiên trước. Test thất bại ở assertion nội dung cũ phải biến mất.
- App chỉ đóng widget khi hết phiên. Bot nằm ngoài AppRoutes được gắn key theo tài khoản, nên state hội thoại vẫn còn. `active` chỉ kiểm tra unmount, không kiểm tra thay phiên.
- Phạm vi: hết phiên khi vẫn ở trang công khai. Không suy rộng thành mọi thao tác đăng xuất; đường chuyển sang login có thể unmount widget.
- Hướng xử lý: xóa/cô lập state theo ranh giới phiên và bỏ phản hồi chatbot còn chờ từ phiên cũ. Đây là riêng tư trên cùng trình duyệt dùng chung, không phải bằng chứng đọc được dữ liệu từ tài khoản khác qua API.
- Nguồn: `apps/web/src/App.tsx:24`, `:53`, `:69`; `apps/web/src/components/ChatBot/Bot.tsx:62`.

### INT03 — HTTP gửi chat không phát thông báo realtime

- Tái hiện ở ranh giới server thật với persistence/Socket.IO giả lập: khởi tạo socket; POST `/api/v1/message/send/11` qua Express router/controller/service thật.
- Kết quả: HTTP200, DTO chứa tin22, repository được gọi đúng một lần, nhưng không có lần phát `newMessage`. Test đối chứng gửi qua handler socket có phát sự kiện và pass.
- Frontend hiện gửi tin bằng HTTP, tab gửi tự thêm tin từ response. Tab khác đang kết nối sẽ thiếu tin đó cho đến khi có lần đọc bù/reload/reconnect. Đây là suy luận từ đường gửi và broadcaster đã tái hiện, chưa phải phiên thử hai trình duyệt thật có tài khoản thật.
- Hướng xử lý: các đường gửi được phép phải dùng cơ chế phát sự kiện sau khi ghi thành công, giữ thứ tự, dedup và quyền hội thoại; kiểm tra cả phản hồi replay để tránh nhân đôi tin.
- Nguồn: `apps/web/src/services/chatService.ts:35`, `apps/api/src/modules/communication-ai/interfaces/http/conversation-v2.controller.ts:58`, `apps/api/src/socket-v2.ts:157`.
- Bằng chứng: `customer-audit-http-chat-final.json`: một test đối chứng pass, một assertion phát sự kiện fail với số lần gọi bằng 0.

## Hai luồng còn thiếu được xác nhận từ source

| Mã | Case thực tế | Phần cần hoàn thiện |
| --- | --- | --- |
| GAP01 | Khách đã tạo đơn chưa trả tiền, đóng tab hoặc đổi thiết bị rồi quay lại lịch sử đơn | Recovery hiện chỉ ở sessionStorage; đóng tab có thể làm mất nó (khôi phục tab tùy trình duyệt có thể giữ lại), thiết bị khác không có nó. Danh sách/chi tiết đơn không có đường kiểm tra và tiếp tục thanh toán từ đơn đang có. Khi giỏ đã bị tiêu thụ và không còn recovery, `/payment` hiện giỏ rỗng. Cần đường phục hồi dựa trên dữ liệu máy chủ, gắn với xử lý an toàn COM01/COM04. |
| GAP02 | Khách đã đặt nhận tại cửa hàng, mở lại đơn để biết phải đến đâu | Chi tiết đơn chỉ hiện `Chi nhánh xử lý #ID`, thiếu tên/địa chỉ điểm nhận. Cần thông tin khách đọc được và cách hiển thị khi chi nhánh đổi thông tin hoặc ngừng hoạt động. |

Nguồn GAP01: `apps/web/src/utils/checkoutRecovery.ts:10`, `apps/web/src/components/PaymentPage/PaymentPage.tsx:179`, `apps/web/src/components/OrdersPage/OrdersPage.tsx`, `apps/web/src/components/OrderDetailsPage/OrderDetailsPage.tsx:171`. Nguồn GAP02: `apps/web/src/components/OrderDetailsPage/OrderDetailsPage.tsx:165`. Hai mục này được xác nhận bằng source, không tính là hai test end-to-end đã chạy.

**Quên/đặt lại mật khẩu** cũng là một nhu cầu customer hợp lệ chưa có. `.phunglm/specs/resend-email-otp.md:62` đã chủ động để chức năng này sang giai đoạn riêng; không tính nó là lỗi hồi quy hoặc phần bị bỏ sót trong phạm vi đã duyệt.

## Ma trận bao phủ

“Tự động” dưới đây nghĩa là các bộ test component/service/HTTP hiện có đã chạy, có giả lập ranh giới; không có nghĩa toàn bộ nhánh đã được bấm thủ công hoặc dùng provider thật. “Source” là kiểm tra mã/contract, không được tính thành test pass.

| Nhóm | Case được xem xét/kiểm tra | Bằng chứng và giới hạn |
| --- | --- | --- |
| Điều hướng/public | Trang chủ, liên kết storefront, trang nội dung, route bảo vệ, route lỗi | Bộ test hiện có và source. Duyệt thật phần danh mục → chi tiết → giỏ → login → register. |
| Tìm/lọc/sắp xếp/phân trang | Tìm không dấu/khoảng trắng; danh mục cha/con; phối hợp điều kiện; rỗng; giá; query sai; back/refresh; loading/retry/phản hồi cũ | Tự động. Trình duyệt thật xác nhận tìm/lọc rỗng/clear/sort và chuẩn hóa `page=999`; tập live chỉ có 6 sản phẩm, chưa thử nhiều trang dữ liệu thật. Quy tắc cha gồm toàn bộ con được giữ. |
| Chi tiết sản phẩm | Ảnh thiếu, size chưa chọn, tồn kho, quantity, thêm giỏ, đánh giá rỗng, lỗi tải | Tự động và duyệt thật: chưa chọn size bị chặn; sizeM tồn25; nhập999 bị chặn ở25; thêm2 vào giỏ guest. |
| Giỏ khách/đăng nhập | Giữ giỏ local, số lượng, reload, gộp giỏ, mạng không rõ kết quả, đổi phiên | Tự động và giỏ guest thật trong trình duyệt. Phát hiện COM03; không ghi giỏ của tài khoản thật. |
| Đăng ký/OTP | Required/bounds; OTP sai/hết hạn/resend; cooldown; CAPTCHA chậm/lỗi; duplicate click; retry; rời trang | Tự động; trình duyệt thật kiểm tra form rỗng. Phát hiện ID-A02/03. OTP/email/CAPTCHA nhà cung cấp không chạy thật. |
| Đăng nhập/phiên/đăng xuất | Sai/đúng thông tin, return URL, request chậm, đổi phiên, 401 cũ/mới, duplicate, logout lỗi/thử lại | Tự động. Phát hiện ID-A01/03; không tạo/đổi tài khoản thật. |
| Hồ sơ/đổi mật khẩu | Nullable/partial/unchanged, validation, sai mật khẩu hiện tại, conflict, lỗi mạng, phản hồi muộn | Tự động. Phát hiện ID-A01 và sự không nhất quán ID-A02. |
| Yêu thích/đánh giá | Guest quay lại sản phẩm, pagination, create/edit/delete, retry, quyền sở hữu, stale response | Bộ test hiện có và source; không gửi đánh giá/yêu thích bằng tài khoản thật. |
| Checkout | Đọc giỏ/điểm nhận/capabilities lỗi, validation, voucher, hàng ngừng bán, submit trùng, mất response, refresh | Tự động; pricing và khóa gọi được kiểm tra bằng service/repository giả lập. Phát hiện COM02. |
| Thanh toán | Quyền đơn, request key, số tiền, callback/IPN contract, trạng thái từ máy chủ, query không đáng tin, retry | Tự động và source; phát hiện COM01/04. Không chuyển tiền, không gọi VNPay thật. |
| Lịch sử/chi tiết đơn | Rỗng/lỗi/not-found, quyền sở hữu, chuyển nhanh đơn, cache customer/admin, session boundary | Tự động; GAP01/02 xác nhận bằng source. |
| Thông báo | Danh sách rỗng/lỗi, trang cũ, đánh dấu/thử lại, thứ tự GET/PATCH, đóng/mở | Tự động. Phát hiện INT01. |
| Chat hỗ trợ | Gửi, ID hợp lệ, dedup/sequence, lịch sử, reconnect nhiều trang, giữ bản nháp, stale response | Tự động và source. Phát hiện INT03; không gửi tin nhắn tới nhân viên thật. |
| Chatbot/gợi ý | Lỗi/thử lại, payload sản phẩm, giới hạn input, rời trang, hết phiên | Tự động; phát hiện INT02. API gợi ý sản phẩm trả502 trong lượt duyệt thật, xem giới hạn bên dưới. |

## Kết quả kiểm thử và bằng chứng

Các file dưới đây nằm trong `.local-runtime/` và được ignore bởi Git. JSON chứa assertion/status; `.log` và `.exit` chứa lệnh và mã thoát khi có. Báo cáo này là tài liệu bàn giao lâu dài; log local chỉ đi cùng checkout hiện tại.

| Lượt chạy | Pass | Fail | Skip | Ý nghĩa |
| --- | ---: | ---: | ---: | --- |
| Web toàn bộ, `customer-audit-web-baseline.json` | 545 | 0 | 0 | 124 file, success=true, exit0. |
| API unit hiện có, `customer-audit-api-unit-baseline.json` | 367 | 0 | 0 | 91 file, success=true, exit0. |
| API integration, `customer-audit-api-integration.json` | 91 | 0 | 250 | 75 file; exit0. 250 test cần hạ tầng không chạy, không được tính là pass. |
| Identity bổ sung API, `customer-audit-identity-api.json` | 0 | 3 | 0 | Ba assertion lỗi có chủ đích để tái hiện ID-A01/02. |
| Identity bổ sung web, `customer-audit-identity-web.json` | 0 | 2 | 0 | Hai assertion tái hiện ID-A02/03. |
| Interactions bổ sung, `customer-audit-interactions.json` | 0 | 2 | 0 | INT01/02 đều fail đúng assertion hành vi. |
| HTTP chat, `customer-audit-http-chat-final.json` | 1 | 1 | 0 | Đối chứng socket pass, INT03 fail do không emit. |
| Commerce web, `customer-audit-commerce-web.json` | 20 | 0 | 0 | 17 test hiện có + 3 test mô tả hành vi lỗi đang tồn tại. |
| Commerce API, `customer-audit-commerce-api.json` | 371 | 3 | 0 | Script thực tế chạy toàn unit lúc có test tạm; 4 test mô tả lỗi commerce pass, 3 fail thuộc identity ở trên. Không gọi lượt này là xanh. |
| Identity hiện có — web/API | 108 / 53 | 0 / 0 | 0 / 4 | Hai báo cáo `customer-audit-identity-existing-{web,api}.json`; 4 skip là Redis concurrency thật. Đã nằm trong các lượt chạy rộng, không cộng trùng. |

Các test commerce cố ý xác nhận **hành vi lỗi hiện tại**, nên pass ở nhóm này là bằng chứng tái hiện, không phải bằng chứng đã sửa. Có 8 assertion tái hiện fail mới (5 identity, 2 interactions, 1 HTTP chat), 7 characterization commerce và 1 đối chứng socket. Không tính lại ba identity fail xuất hiện trong lượt commerce API.

Mã nguồn test tái hiện được lưu thành `.txt` trong `.local-runtime/` và gỡ khỏi thư mục discovery sau audit, để không để lại test đỏ trong suite thông thường khi chưa thực thi bản sửa. Không sửa assertion/config của test hiện có. Khi sửa, chuyển các case tương ứng thành test hồi quy với kỳ vọng đúng rồi kiểm tra RED/GREEN.

- `customer-audit-identity-api.test.ts.txt` → vị trí tái chạy `apps/api/tests/unit/customerAuditIdentity.test.ts`.
- `customer-audit-identity-web.test.tsx.txt` → `apps/web/tests/unit/commerce/customerAuditIdentity.test.tsx`.
- `customer-audit-commerce-api.test.ts.txt` → `apps/api/tests/unit/customerAuditCommerce.test.ts`.
- `customer-audit-commerce-web.test.tsx.txt` → `apps/web/tests/unit/commerce/customerAuditCommerce.test.tsx`.
- `customer-audit-interactions.test.tsx.txt` → `apps/web/tests/unit/customerAuditInteractions.test.tsx`.
- `customer-audit-http-chat.test.ts.txt` → `apps/api/tests/unit/customerAuditHttpChat.test.ts`.

Lệnh bộ kiểm thử hiện có, chạy từ repo root:

```powershell
npm test --workspace @sales/web -- --maxWorkers=1 --reporter=json --outputFile=../../.local-runtime/customer-audit-web-baseline.json
npm run test:unit --workspace @sales/api -- --maxWorkers=1 --reporter=json --outputFile=../../.local-runtime/customer-audit-api-unit-baseline.json
npm run test:integration --workspace @sales/api -- --maxWorkers=1 --reporter=json --outputFile=../../.local-runtime/customer-audit-api-integration.json
npm run db:check
```

## Quan sát trên trình duyệt thật

React local5186 nối API local8086 và MySQL thật ở các lượt đọc. Preflight DB pass. Danh mục hiện có 6 sản phẩm và 3 danh mục; thao tác đã thực hiện:

1. Tìm `  ao   so mi  ` được sản phẩm Oxford; chọn Quần khi đang tìm dẫn đến trạng thái rỗng; xóa điều kiện khôi phục 6 sản phẩm.
2. Sắp giá giảm dần ra 799.000, 699.000, 649.000, 549.000, 499.000, 249.000đ theo thứ tự DOM.
3. Mở sản phẩm7: có fallback ảnh, 4 size, đánh giá rỗng. Thêm khi chưa chọn size bị cảnh báo. ChọnM tồn25, nhập999 được giới hạn25 và nút tăng bị khóa.
4. Thêm số lượng2 vào giỏ guest, badge hiện2; reload vẫn giữ. Chỉ thay localStorage, không ghi giỏ vào DB.
5. Đi từ giỏ tới route cần đăng nhập; submit login/register rỗng hiện lỗi required. Không gửi OTP hoặc tạo tài khoản thật.
6. Mở `/products?sort=price-desc&page=999`: URL bỏ page ngoài phạm vi, giữ sort và giỏ guest2.

API request log: `customer-audit-live-api.log`; DB preflight: `customer-audit-db-check.log`; ảnh: `customer-audit-live-catalog.png`.

## Giới hạn và trạng thái bàn giao

- Chưa chứng minh toàn bộ hành trình có ghi dữ liệu trên MySQL thật. Tạo database test tách biệt bị DB từ chối quyền `ER_DBACCESS_DENIED_ERROR`; không dùng database nghiệp vụ để chạy các case tạo/xóa dữ liệu thay thế. 250 test integration hạ tầng bị skip.
- OTP/email, CAPTCHA, VNPay và AI provider thật chưa được xác minh. Lượt duyệt thật ghi nhận `/product/recommend/7` trả502 trong khi dữ liệu chi tiết/size/tồn kho/đánh giá vẫn tải được. Chưa xác định nguyên nhân tầng AI/cấu hình, nên luồng gợi ý live còn cần kiểm tra, không kết luận đã đạt.
- Lượt tiếp tục browser sau gián đoạn bị chặn bởi chính sách công cụ khi tab đang ở trang lỗi; không vượt chặn. Các quan sát và ảnh trên đã lấy thành công trước đó. Server kiểm thử local được dừng sau lượt duyệt.
- Không thực hiện vòng kiểm tra mobile, nhiều trình duyệt hoặc screen reader mới trong audit này. Tải catalog lớn và thiếu snapshot version phía server vẫn là giới hạn đã ghi ở các báo cáo trước, chưa được chứng minh bằng load test ở đây.
- Giữ quyết định Google production tắt, contact verification ngoài phạm vi, chính sách hủy/hoàn tiền hiện có và danh mục cha gồm tất cả danh mục con. Không đưa các quyết định đó vào danh sách bug.
- Đợt audit không sửa production, schema hoặc dependency; không commit/push/PR/deploy. Giữ nguyên các thay đổi đang có trong checkout.
- `git diff --check` không phát hiện lỗi whitespace; Git có cảnh báo LF/CRLF trên các file đã thay đổi từ trước. Không chạy lại build/typecheck vì lượt này chỉ thêm tài liệu và test tái hiện tạm thời, không sửa production.
- Một lượt review độc lập đã đối chiếu source và bằng chứng của cả 10 lỗi và 2 gap; không phát hiện kết luận sai. Các giới hạn của từng bằng chứng được giữ trong mô tả trên.

Thứ tự xử lý đề xuất: ID-A01 → COM01/COM02/COM04 cùng GAP01 → INT02 → COM03/ID-A02/ID-A03 → INT01/INT03 → GAP02. Mỗi nhóm cần test hồi quy riêng, sau đó kiểm chứng trên DB test và provider sandbox trước khi kết luận sẵn sàng vận hành.
