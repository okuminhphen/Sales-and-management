# Trang chủ và Tài khoản — các case còn thiếu

Ngày: 2026-10-19. Phạm vi: kiểm tra code, test hiện có và chạy test; đề xuất, chưa triển khai thay đổi hai module.

Cập nhật cùng ngày: người dùng đã yêu cầu và được triển khai các case Tài khoản TK01–TK08; xem `.phunglm/reviews/account-cases.md` để biết thay đổi và bằng chứng test. Các mục Trang chủ vẫn là đề xuất. Nội dung dưới đây giữ lại kết quả rà soát trước khi triển khai.

## Kết quả xác minh hạ tầng

- Docker MySQL/Redis/RabbitMQ healthy; Qdrant đang chạy và xác thực API thành công.
- Database test: sale_and_managements_db_test, 127.0.0.1:4306; đủ 6 migration, không pending. Không chạy test vào database development chính.
- Bật RUN_DATABASE_V2_TESTS và RUN_INFRASTRUCTURE_TESTS; chạy npm run test:integration --workspace @sales/api -- --testTimeout=30000 --hookTimeout=60000 --reporter=json --outputFile=../../.local-runtime/infrastructure-validation-2026-10-19.json.
- 73 file, 325 test đạt, 0 thất bại, 0 skip. Trong đó inventoryV2Http 3/3; databaseV2CustomerProfile 3/3; identityV2Http 7/7; otpConcurrency 8/8.
- RabbitMQ: confirmed publish -> receive -> ack trên queue exclusive/auto-delete, không dùng queue nghiệp vụ. Qdrant: authenticated GET /collections, không sửa collection.
- Web tests hiện có của HomeView, AccountPage, userSession: 6/6 đạt. HomeView có 3 test; AccountPage có 1 test mock dịch vụ, chưa phải hành trình UI/API thực.

## Chưa có xử lý hoặc nghiệp vụ chưa hoàn tất

| ID | Kịch bản người dùng | Khoảng thiếu trong code | Ưu tiên |
| --- | --- | --- | --- |
| TC01 | Tải sản phẩm trang chủ lỗi, mạng hồi phục, muốn thử lại | HomeView chỉ báo lỗi, không có nút retry; Home chỉ fetch khi status idle nên lỗi failed không tự phục hồi khi quay lại trang | Cao |
| TC02 | Bấm Hàng mới về / Thiết kế nổi bật / Lựa chọn ưu đãi | Link chỉ tìm tên chứa hang moi / thiet ke noi bat / uu dai. Chưa có tiêu chí nghiệp vụ tương ứng, có thể ra rỗng dù catalog có sản phẩm mới/ưu đãi | Vừa; cần thống nhất tiêu chí |
| TC03 | Hai khách có sở thích khác nhau xem Sản phẩm dành cho bạn | Home lấy 8 sản phẩm đầu từ catalog chung, chưa gọi recommendation cá nhân; badge Mới chỉ phụ thuộc vị trí 2 sản phẩm đầu | Vừa; cần thống nhất cá nhân hóa/badge |
| TC04 | Nhập email hợp lệ và đăng ký nhận bản tin | Form xác nhận chưa gửi server; chưa có đăng ký/lưu thật, chống trùng hoặc hủy đăng ký | Thấp; nghiệp vụ mới cần chốt |
| TK01 | Hồ sơ có phone null, khách chỉ sửa họ tên; hoặc fullname null, chỉ sửa phone | Form gửi cả fullname và phone, chuyển null thành chuỗi rỗng. API từ chối field rỗng; thay đổi hợp lệ của field kia cũng thất bại. Cần gửi field thay đổi hoặc thống nhất validation bắt buộc | Cao |
| TK02 | Nhập tên trống/quá 255 ký tự, phone có chữ hoặc quá độ dài; lưu hồ sơ | UI không validation/inline error cho các trường này. API có giới hạn độ dài nhưng phone chỉ min/max, chưa có kiểm tra nội dung số điện thoại | Cao; quy tắc định dạng cần chốt |
| TK03 | Đổi mật khẩu với mật khẩu hiện tại sai, mạng lỗi hoặc server 503 | Axios reject HTTP 400/503; thunk catch chỉ rejectWithValue, component catch không hiển thị gì. Nhánh toast.error của thunk chỉ chạy khi HTTP thành công nhưng EC=1; không bao phủ lỗi thực tế | Cao |
| TK04 | Mạng chậm, bấm liên tiếp Cập nhật mật khẩu | Không có pending/fulfilled/rejected reducer cho updatePasswordThunk, không có local busy state. Button dùng user.loading nên không khóa theo request đổi mật khẩu. Backend có compare-and-swap nhưng UI vẫn gửi trùng | Cao |
| TK05 | Đọc hồ sơ lỗi tạm thời, muốn thử tải lại | Chỉ hiển thị FeedbackState, không có retry trong trang | Vừa |

## Có xử lý nhưng chưa có test UI chuyên biệt

- TC05: API banner rỗng/lỗi, URL ảnh banner hỏng -> banner mặc định vẫn hiển thị và link dùng được. Có code fallback; chưa có test cho container/ảnh lỗi.
- TC06: catalog rỗng -> đúng trạng thái Chưa có sản phẩm nổi bật, các CTA khác vẫn dùng được. Có code; chưa có assertion chuyên biệt trong HomeView tests.
- TK06: mật khẩu mới dưới 8 ký tự, xác nhận sai hoặc trùng mật khẩu cũ -> lỗi đúng field, không gọi API. Có validation; chưa có test AccountPage cho các nhánh này.
- TK07: đổi mật khẩu thành công -> xóa ba ô mật khẩu; thất bại -> giữ dữ liệu và báo lỗi. Có reset thành công; chưa có test AccountPage. Lỗi thất bại còn thiếu xử lý như TK03.
- TK08: lưu hồ sơ -> reload vẫn đúng dữ liệu và session; token hết hạn -> trở về đăng nhập. Có test service/reducer/middleware ở các lớp khác, chưa có test hành trình AccountPage xuyên UI/API.

Không coi kiểm soát owner là tính năng thiếu: API đã kiểm tra customerId từ phiên và integration test đã kiểm tra truy cập hồ sơ khác trả 403. Không đề xuất cho sửa email trực tiếp: hiện bị khóa có chủ đích và cần flow xác thực riêng.

## Nguồn đối chiếu

- apps/web/src/components/Home/Home.tsx, tests/unit/storefront/home.test.tsx.
- apps/web/src/pages/AccountPage/AccountPage.tsx, tests/unit/commerce/accountPage.test.tsx.
- apps/web/src/store/slices/userSlice.ts, services/userService.ts.
- apps/api/src/modules/identity-access/interfaces/http/identity-v2.dto.ts, identity-v2.routes.ts.
- apps/api/tests/integration/databaseV2CustomerProfile.test.ts, identityV2Http.test.ts.

Các khoảng thiếu được xác định qua đọc code và test. Chưa tự động hóa các case đề xuất và chưa chạy trình duyệt để tái hiện từng case.
