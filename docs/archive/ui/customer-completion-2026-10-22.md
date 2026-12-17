# Hoàn thiện các case customer — 2026-10-22

Tiếp tục theo yêu cầu hoàn thành các case còn thiếu trong luồng customer hiện có. Giữ nguyên checkout đang có nhiều thay đổi trên `develop`; danh sách dưới đây chỉ mô tả đợt này. Spec/plan: `.phunglm/{specs,plans}/customer-completion.md`.

## Các case đã xử lý

| Mã | Tình huống thực tế | Kết quả |
| --- | --- | --- |
| CC01 | Bấm đăng ký/gửi lại OTP nhiều lần khi CAPTCHA hoặc mạng chậm; sửa thông tin giữa lúc xác minh/tạo tài khoản | Khóa toàn bộ thao tác từ trước CAPTCHA đến hết yêu cầu. Giữ đúng dữ liệu của lần gửi; lỗi mở lại thao tác để thử lại. Rời trang không tiếp tục bước đăng ký phía client. |
| CC02 | Rời trang đăng nhập, đăng xuất hoặc có phiên mới trước khi phản hồi đăng nhập cũ về | Chỉ request đăng nhập hiện hành được lưu phiên. Hủy request khi unmount; kết quả cũ không ghi đè phiên, gộp giỏ hoặc điều hướng lại. |
| CC03 | Chuyển nhanh danh sách/chi tiết đơn; dữ liệu hoặc phản hồi quản trị còn tồn tại khi mở luồng customer | Phản hồi đọc cũ không ghi đè màn hình hiện tại. Cache phân biệt customer/admin; không hiện dữ liệu admin trong lúc customer đang tải hoặc bị từ chối truy cập. Phản hồi admin đến sau khi đổi phiên không được ghi vào cache đã reset. Giữ hành vi cập nhật đơn của admin. |
| CC04 | Đã đánh dấu thông báo là đã đọc nhưng GET cũ trả về chưa đọc; đánh dấu thất bại ở trang lịch sử | Trạng thái đã xác nhận không bị GET cũ đảo ngược. Nút thử lại thực hiện lại đúng thao tác đánh dấu thất bại và giữ các hàng đã tải. |
| CC05 | Mất kết nối chat bỏ lỡ hơn một trang tin; cần xem lịch sử cũ; đồng bộ dở dang bị lỗi hoặc lại mất mạng | Tải bù qua cursor đến mốc trước khi mất kết nối, loại trùng và sắp xếp theo sequence. Có tải tin cũ và thử lại riêng; giữ lịch sử/bản nháp. Mốc đồng bộ không bị tin realtime hoặc phản hồi gửi tin đến muộn đẩy vượt khoảng còn thiếu. |
| CC06 | Khách chưa đăng nhập bấm yêu thích/đánh giá ở chi tiết sản phẩm | Giữ pathname, query và hash của sản phẩm để quay lại sau đăng nhập qua cơ chế return path an toàn hiện có. |

## Kiểm chứng

- Thêm **45 test hồi quy**, gồm 4 test root-store bổ sung từ review cuối. **Full suite cuối: 545/545 pass, 124 file, 0 fail, 0 skip**, JSON `success=true`, lệnh exit0. Lệnh: `npm test --workspace @sales/web -- --maxWorkers=1 --reporter=json --outputFile=../../.local-runtime/customer-completion-web-verified.json`. Log/JSON/exit ở `.local-runtime/customer-completion-web-verified.*`.
- Root `npm run typecheck` sau bản sửa cuối: API thường/strict và web đều pass, exit0; `customer-completion-typecheck-verified.log` và `.exit`.
- Root `npm run build` sau bản sửa cuối: API/web pass, exit0; `customer-completion-build-verified.log` và `.exit`. Còn cảnh báo kích thước chunk React khoảng530kB đã có từ trước.
- `git diff --check`: pass exit0; `customer-completion-diff-check.log` và `.exit`.
- Các test dùng request trì hoãn, reducer/store thực và mock ở ranh giới service để kiểm tra thứ tự phản hồi, lỗi/thử lại, hủy, đổi phiên và luồng UI. Không bỏ test hoặc nới timeout để làm xanh.

Quá trình RED/GREEN được giữ lại trong `.local-runtime/`:

| Evidence `customer-completion-*` | Kết quả và ý nghĩa |
| --- | --- |
| `core-red.json` | 16 pass / 16 fail trước sửa login/registration/order |
| `additional-red.json` | 11 fail trước sửa thêm order/chat/notification |
| `core-green.json` | 58/58 pass sau sửa nhóm đầu |
| `interactions-first.json` | 63 pass / 3 fail: tái hiện admin mutation đến muộn vào cache customer |
| `last-red.json` | 30 pass / 3 fail: retry đánh dấu thông báo và return context sản phẩm |
| `chat-anchor-red.json` | 39 pass / 2 fail: mốc tải bù bị đẩy bởi queued reconnect/realtime hoặc HTTP send acknowledgement |
| `full-web.json` | 540/541 pass: test sẵn có AORD03 phát hiện pending admin mutation cần vô hiệu hóa detail read cũ |
| `order-final.json` | 21/21 pass sau sửa quyền sở hữu cache ở pending admin mutation; giữ nguyên assertion cũ |
| `full-web-final.json` | 541/541 pass trước phát hiện cache reset ở review cuối |
| `reset-scope-red.json` | 9 pass / 4 fail: root store cho phản hồi admin muộn vào cache reset; UI vẫn hiện đơn khác sau khi customer read bị từ chối |
| `reset-scope-green.json` | 30/30 pass sau yêu cầu scope admin rõ ràng cho admin mutation success/failure, gồm test mới và các hồi quy order/session sẵn có |
| `web-verified.json` | **545/545 pass** sau toàn bộ sửa đổi và review cuối; exit0 |

Runner trong sandbox từng thoát trước assertion; các lần đó không được tính là RED. Các kết quả ở bảng trên lấy từ lượt chạy test thực ngoài sandbox, với exit code và báo cáo tương ứng.

## Kiểm tra trình duyệt

Chạy ứng dụng React thật tại localhost5185 với HTTP và Socket.IO fixture local trong `.local-runtime/vite.customer-completion.config.mjs`; không dùng API/MySQL hoặc nhà cung cấp thật.

- Điền form đăng ký bằng dữ liệu giả; xác nhận cả năm ô nhập và nút gửi khóa trong lúc chờ OTP. Màn hình OTP khóa thao tác quay lại, nhập, xác minh, gửi lại và sửa email trong lúc resend đang chạy.
- Đăng nhập fixture thành công, mở hỗ trợ. Ban đầu hiển thị tin12–61; tải lịch sử cũ với `beforeSeq=12` bổ sung tin1–11.
- Giữ một bản nháp chưa gửi, tăng fixture lên162 tin và ngắt kết nối Socket.IO. Sau reconnect, client đọc trang mới rồi `beforeSeq=113`, `beforeSeq=63`, bổ sung đủ101 tin62–162, giữ tin1–61 và bản nháp. Không gửi tin nhắn thật.
- Nhật ký request không chứa nội dung form: `.local-runtime/customer-completion-browser-requests.jsonl`. Ảnh kết quả: `.local-runtime/customer-completion-chat-browser.png`.

Tab kiểm thử đã đóng và server fixture đã dừng sau kiểm tra.

![Chat local tải bù tới tin162 và giữ bản nháp](../../.local-runtime/customer-completion-chat-browser.png)

## Phạm vi hoàn thành và giới hạn

Đã hoàn thành CC01–CC06 và các lỗi hồi quy phát hiện trong vòng kiểm chứng này. Đây là kết quả cho các luồng hiện có đã rà soát, không phải cam kết không thể xuất hiện lỗi hay yêu cầu nghiệp vụ mới.

OTP/email, CAPTCHA, OAuth và VNPay live chưa được xác minh trong đợt này. Google production tiếp tục tắt theo quyết định trước. Không thay đổi quy tắc danh mục cha gồm tất cả danh mục con, quyền truy cập, chính sách hủy/hoàn tiền, schema, public API hoặc dependency. Giới hạn payload toàn catalog và thiếu snapshot version phía server vẫn như báo cáo trước.

Đợt này chỉ sửa web; không sửa API/Python nên không chạy lại runtime test suite của hai phần đó. Chưa commit, push, tạo PR hoặc deploy.

## File của đợt này

Production dưới `apps/web/src/`: `store/slices/userSlice.ts`, `store/slices/orderSlice.ts`, `components/Login/Login.tsx`, `components/Register/Register.tsx`, `components/OrdersPage/OrdersPage.tsx`, `components/OrderDetailsPage/OrderDetailsPage.tsx`, `components/NotificationInbox/NotificationInbox.tsx`, `components/ChatRealTime/ChatRealTime.tsx`, `components/ProductDetails/ProductDetails.tsx`, `services/chatService.ts`.

Test mới dưới `apps/web/tests/unit/`: `commerce/customerCompletionIdentity.test.tsx`, `commerce/customerCompletionCommerce.test.tsx`, `customerCompletionInteractions.test.tsx`, `customerCompletionChat.test.tsx`, `customerCompletionChatService.test.ts`. Bổ sung case vào `commerce/customerLoginRecovery.test.tsx` và `commerce/productDetails.test.tsx`.
