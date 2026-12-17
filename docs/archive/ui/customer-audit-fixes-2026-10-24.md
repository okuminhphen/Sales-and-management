# Sửa các lỗi customer sau kiểm thử — 2026-10-24

Cập nhật kiểm tra: 2026-10-26.

Đã sửa 10 lỗi và bổ sung 2 luồng thiếu trong [báo cáo kiểm thử 2026-10-23](customer-flow-audit-2026-10-23.md), theo phê duyệt “ok sửa đi”. Các bộ kiểm tra tự động, typecheck và build đã đạt trong môi trường hiện có. Bản ghi này tiếp nối bằng chứng ban đầu; không thay thế lịch sử tái hiện lỗi.

## Thay đổi theo case

| Mã | Hành vi sau sửa | Regression chính |
| --- | --- | --- |
| ID-A01 | Mật khẩu mới/đổi mật khẩu được kiểm tra đầy đủ, gồm Unicode và phần sau byte 72. Hash có phiên bản, giữ tương thích có giới hạn với hash cũ. | `customerIdentityRegression.test.ts`, nhóm auth/password service |
| ID-A02 | Đăng ký và hồ sơ cùng quy tắc số điện thoại: 8–30 ký tự, ít nhất 8 chữ số, chỉ chữ số và dấu phân cách được phép. Web chặn dữ liệu sai trước bước OTP. | DTO và `customerRegistrationRecovery.test.tsx` |
| ID-A03 | Giữ đường dẫn customer an toàn qua đăng nhập → đăng ký → quay lại đăng nhập/thành công, gồm query/hash. | `customerRegistrationRecovery.test.tsx` |
| COM01 | Phân biệt lần thanh toán đã thất bại với giao dịch chưa rõ kết quả; chỉ đổi khóa sau từ chối xác định. Máy chủ kiểm tra lại quyền, số dư, giao dịch đang chờ và giữ hàng trước khi cấp lần mới. | `customerAuditPaymentFixes.test.tsx`, `customerPaymentRecoveryV2.test.ts`, `vnpayAttemptRecoveryV2Repository.test.ts` |
| COM02 | Đọc số dư từ máy chủ sau tạo đơn; đơn 0đ đi đến kết quả đặt hàng, không gọi VNPay. Worker không giải phóng hold đơn 0đ vì qua thời hạn thanh toán; nhân viên vẫn xác nhận/hủy theo quy trình hiện có. | `customerAuditPaymentFixes.test.tsx`, `zeroBalanceReservationExpiryV2.test.ts`; thêm case MySQL chưa chạy |
| COM03 | Gỡ marker gộp giỏ khi máy chủ trả từ chối nghiệp vụ rõ ràng; giữ marker khi timeout/5xx/mất phản hồi để tránh cộng số lượng hai lần. | `guestCartSessionMerge.test.ts` |
| COM04 | Không trả link VNPay đã hết hạn như link dùng được; giao dịch chưa rõ vẫn được giữ để đối soát. | `customerPaymentRecoveryV2.test.ts`, request/gateway tests |
| INT01 | Phản hồi đánh dấu đã đọc vẫn được giữ khi đóng/mở hộp thông báo trong cùng phiên; phản hồi của phiên/phạm vi cũ bị bỏ qua. | `customerAuditInteractionFixes.test.tsx`, notification tests |
| INT02 | Xóa hội thoại chatbot và bỏ phản hồi đang chờ khi hết phiên/đổi phiên; sửa hồ sơ thông thường giữ cuộc hội thoại hiện tại. | `customerAuditInteractionFixes.test.tsx`, session tests |
| INT03 | Tin gửi qua HTTP phát sự kiện vào cùng phòng hội thoại sau khi ghi thành công. Replay không phát thêm sự kiện; đọc lịch sử phục hồi khi phát realtime lỗi. | `customerHttpChatBroadcast.test.ts`, socket/service tests |
| GAP01 | Lịch sử và chi tiết đơn có đường kiểm tra/tiếp tục thanh toán theo dữ liệu server, dùng được khi mất tab cũ. Chặn trả thêm nếu trạng thái chưa rõ hoặc đã hoàn tiền. | `customerAuditOrderFixes.test.tsx`, `customerAuditPaymentFixes.test.tsx`, `paymentRecoveryContract.test.ts` |
| GAP02 | Hiện tên/địa chỉ hiện tại của điểm nhận; có tải lại và hướng dẫn liên hệ khi điểm nhận không còn trong danh sách. | `customerAuditOrderFixes.test.tsx` |

## Quyết định và tương thích

### Mật khẩu

Hash mới dùng bcrypt cost 12 trên digest SHA-384 base64 có domain riêng, kèm tiền tố `$happyshop-bcrypt-sha384-v1$`. Đầu vào bcrypt là 64 byte; mọi byte của mật khẩu được đưa vào digest. Giá trị lưu vẫn vừa cột hiện có, không thêm dependency hoặc migration.

Hash bcrypt cũ chỉ xác minh đầu vào tối đa 72 byte UTF-8. Đầu vào dài hơn bị từ chối sau khi thực hiện phép so sánh bcrypt. **Nếu tài khoản cũ từng dùng mật khẩu dài hơn 72 byte, mật khẩu đầy đủ đó có thể không đăng nhập được sau bản sửa.** Hash cũ đã mất phần đuôi, không thể khôi phục hoặc phân biệt một mật khẩu đúng 72 byte với tiền tố của mật khẩu dài hơn. Không tự di chuyển hash hoặc đặt lại tài khoản. Luồng quên/đặt lại mật khẩu vẫn là phần đã được hoãn riêng trong spec hiện có; cần xử lý tương thích các tài khoản đó trước khi triển khai.

### Thanh toán và giữ hàng

`GET /order/:id/payment-status` giữ các trường cũ và thêm `recovery`: `pay`, `resume`, `wait`, `none`. `resume` chứa khóa gốc và hạn thanh toán. Đây là gợi ý UI; lệnh tạo payment vẫn kiểm tra quyền và điều kiện dưới khóa database. Client hỗ trợ phản hồi cũ không có trường này nhưng chỉ hiển thị nút phục hồi mới khi có hành động rõ ràng.

Các lỗi HTTP409 của tạo link bổ sung `code` trên envelope hiện có: `PAYMENT_ATTEMPT_FAILED`, `PAYMENT_REDIRECT_EXPIRED`, `PAYMENT_IN_PROGRESS`, `ORDER_NOT_PAYABLE`. Timeout không phải thất bại xác định. Link hết hạn không tự làm payment thất bại, không gia hạn link bằng timestamp mới và không tự giải phóng hàng.

Đơn 0đ không cần payment 0đ. Worker đọc tổng đơn dưới khóa order, giữ hold active để nhân viên xử lý. Hold active tiếp tục được trừ khỏi tồn khả dụng dù qua TTL; xác nhận xóa hạn hold; hủy vẫn giải phóng theo quy trình. Không tự hoàn tất giao nhận.

Review còn phát hiện điều kiện quan trọng cho COM01: một số phản hồi có chữ ký VNPay chưa phải kết quả thất bại cuối cùng. Mã phản hồi 07 có thể đã trừ tiền; trạng thái 01/04/05/06/07 cũng cần xử lý thận trọng. Đối chiếu [tài liệu PAY chính thức](https://sandbox.vnpayment.vn/apis/docs/thanh-toan-pay/pay.html). Gateway chỉ xác nhận thành công với 00/00, chỉ xem là thất bại xác định khi mã từ chối được biết đi cùng trạng thái 02; các tổ hợp còn lại giữ `processing`. Callback thành công đến sau vẫn được xử lý; callback cũ không làm giảm trạng thái đã hoàn tất.

Callback thất bại xác định mới ghi loại sự kiện `vnpay.payment.failed.definitive` trong bảng hiện có. Bản ghi VNPay `failed`/`cancelled` cũ thiếu bằng chứng này phải chờ đối soát, vì dữ liệu cũ không lưu mã gốc để chứng minh chưa thu tiền. Không tự sửa dữ liệu lịch sử. Cùng điều kiện được áp dụng cho tạo lần thanh toán mới, hết hạn giữ hàng và thao tác đơn liên quan.

Trang kết quả 0đ dùng “Đơn hàng không cần thanh toán”, vì trạng thái tài chính 0đ cũng có thể thuộc đơn đã hủy. Khách xem chi tiết để biết trạng thái đơn; không suy ra đặt hàng/giao nhận thành công chỉ từ số dư.

### Phiên và thông tin điểm nhận

Trạng thái UI riêng của khách gắn với lần đăng nhập qua session epoch, không chỉ ID tài khoản/token. Bot và chat dùng key khác nhau; kể cả logout/login cùng token được React gộp trong một lượt render cũng xóa nội dung riêng cũ. Sửa hồ sơ không tăng epoch. Giữ ngoại lệ cho trang login để submit/merge đang chạy không bị tạo lại giữa chừng. Việc phát tin chat diễn ra sau commit; không thay quyền phòng hội thoại hoặc dedup của writer.

Điểm nhận lấy từ danh sách chi nhánh public hiện tại và ghi rõ đây là thông tin hiện tại. Không tạo dữ liệu lịch sử giả khi chi nhánh đã đổi địa chỉ hoặc ngừng hiển thị.

## File triển khai chính

- API identity: `modules/identity-access/application/password-hasher.ts`, `interfaces/http/identity-v2.dto.ts`.
- API payment: `payment-status-v2.service.ts`/repository, `vnpay-payment-request-v2.service.ts`, `vnpay-attempt-v2.repository.ts`, expiry helper, gateway và controller.
- API inventory/commerce: `inventory-reservation-expiry-v2.repository.ts`, `inventory-reservation-v2.repository.ts`, `order-cancellation-v2.repository.ts`, `order-confirmation-v2.repository.ts`.
- API communication: `conversation-message-v2.service.ts`, `routes/conversation-v2.ts`, `socket-v2.ts`.
- Web: Login/Register, `customerReturnPath.ts`, `customerPhone.ts`, account form; `guestCartMerge.ts`; `paymentService.ts`, `orderPaymentFlow.ts`, PaymentPage/PaymentStatus; OrdersPage/OrderDetailsPage và `PickupLocation.tsx`; App, phiên customer, NotificationInbox và regression liên quan.

Các tên file API ở trên nằm trong `apps/api/src/`; web ở `apps/web/src/`. Test nằm trong `apps/api/tests/` và `apps/web/tests/unit/`. Các thay đổi có trước lượt sửa này được giữ nguyên. Chưa commit/push/triển khai.

## Kết quả kiểm tra

| Bộ kiểm tra | Đạt | Lỗi | Bỏ qua | Kết quả |
| --- | ---: | ---: | ---: | --- |
| Toàn bộ web | 595 | 0 | 0 | 130 file, exit0 |
| API unit | 553 | 0 | 0 | 99 file, exit0 |
| API integration | 103 | 0 | 251 | 75 file, exit0; skip cần hạ tầng |
| Typecheck toàn workspace | — | — | — | exit0 sau các guard cuối |
| Build toàn workspace | — | — | — | API và web exit0; có cảnh báo chunk Vite >500 kB |
| `git diff --check` | — | — | — | exit0 |

Các số đếm là kết quả full suite, không cộng lại các lượt focused bị trùng. Regression giữ hàng VNPay cũ đã chạy RED 2 pass/10 fail trước sửa; cả 12 case đạt sau sửa. Regression giữ hàng 0đ chạy RED 1 pass/1 fail; cả 2 đạt sau sửa. Nhóm callback VNPay chưa rõ kết quả có 22 test đạt. Các file bằng chứng nằm trong `.local-runtime/customer-fixes-*-final.{json,log,exit}`; lượt khởi động Vitest lỗi sandbox không được tính là RED. Build trong sandbox bị kẹt trước khi chạy workspace đã được dừng và chạy lại ngoài sandbox.

Lệnh tổng hợp:

```text
npm test --workspace @sales/web -- --maxWorkers=1 --reporter=json --outputFile=../../.local-runtime/customer-fixes-web-final.json
npm run test:unit --workspace @sales/api -- --maxWorkers=1 --reporter=json --outputFile=../../.local-runtime/customer-fixes-api-unit-final.json
npm run test:integration --workspace @sales/api -- --maxWorkers=1 --reporter=json --outputFile=../../.local-runtime/customer-fixes-api-integration-final.json
npm run typecheck
npm run build
git diff --check
```

## Giới hạn xác minh

- Test component/service/HTTP dùng ranh giới giả lập; chúng không chứng minh giao dịch nhà cung cấp thật đã chạy.
- Các test MySQL/Redis/hạ tầng yêu cầu môi trường riêng giữ nguyên điều kiện skip. Không chuyển các test ghi dữ liệu sang database nghiệp vụ để tránh skip. Lần kiểm tra trước không có quyền tạo database test (`ER_DBACCESS_DENIED_ERROR`).
- Chưa kiểm tra live/sandbox merchant VNPay, gửi OTP/email, CAPTCHA thật hoặc AI provider thật. Chưa có lượt browser mới xác nhận giao diện sau bản sửa; bằng chứng browser trong báo cáo audit chỉ phản ánh bản trước sửa.
- Kết quả hoàn thành là phạm vi 10 lỗi + 2 luồng đã duyệt và các điều kiện an toàn phát hiện khi review; không khẳng định mọi trường hợp customer có thể xảy ra đều đã được kiểm thử.
