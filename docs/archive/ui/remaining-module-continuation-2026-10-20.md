# Kiểm thử bổ sung các module còn lại — 20/10/2026

Tiếp nối [bảng đối chiếu 63 ID ngày 19/10](remaining-module-implementation-2026-10-19.md). Người dùng giữ nghiệp vụ hiện có, chưa có sandbox dịch vụ ngoài và chọn tiếp tục kiểm thử tự động khi chưa mở được trình duyệt local. Kết quả dưới đây không thay thế bằng chứng lịch sử bằng một tuyên bố đã chạy đủ mọi hành trình hai trình duyệt.

## Lỗi đã sửa và ca bổ sung

| ID | Kịch bản và kết quả | Bằng chứng |
| --- | --- | --- |
| BNR03 | Xóa banner đã bị xóa ở nơi khác trả 404: tải lại danh sách, bỏ thao tác trên hàng cũ, giữ lỗi rõ ràng. Hủy hộp xác nhận A rồi mở B: phản hồi A không đóng B. | `bannerStaleContext.test.tsx`: 2 ca |
| META01/META02 | HTTP409 giữ bản chỉnh danh mục để sửa và gửi lại; xóa bị từ chối vì tham chiếu giữ hàng. HTTP404 tải lại danh sách để bỏ hàng đã bị xóa. Không thêm ràng buộc mọi tên danh mục phải duy nhất. | `metadataConflictRecovery.test.tsx`: 3 ca; lỗi conflict là mô phỏng tại biên HTTP |
| REQ02/REQ03 | Hai lần xác nhận duyệt trước khi React cập nhật chỉ gửi một lệnh. Phản hồi duyệt A không đóng hộp xác nhận B. Sửa đã được máy chủ xác nhận nhưng đọc lại thất bại: đóng form đã lưu, nút thử lại chỉ tải danh sách. Sửa thua duyệt trả 409: tải trạng thái đã duyệt, giữ ghi chú chưa lưu, khóa gửi lại bản sửa cũ. | `stockRequestConflictRecovery.test.tsx`: 4 ca; Redux thật, service HTTP mô phỏng |
| REQ04 | Lý do từ chối rỗng hoặc dài 501 ký tự giữ bản nhập, báo lỗi và không gửi lệnh; giới hạn theo DTO hiện có là 1–500 sau trim. | Cùng file trên: 2 ca tham số |
| ORG02/ORG04 | Liên kết tài khoản đã lưu nhưng tải hồ sơ thất bại: xác nhận kết quả lưu và chỉ thử lại đọc. Chuyển sang thao tác khác lúc lệnh cũ đang chạy: phản hồi cũ giữ bản nhập mới. Phân công quản lý chống hai submit trong cùng lượt render; tải nhân viên thất bại sau lưu có nút thử lại đọc, không gửi lại phân công. | `assignmentAcknowledgement.test.tsx`: 4 ca |
| RBAC01/INV01/AORD01/REQ02/TRF01 | JWT hợp lệ của hai quản lý có quyền tại chi nhánh mình. Truy cập trực tiếp tài nguyên chi nhánh khác hoặc giả branch/actor qua query/body bị chặn; có đối chứng đọc thành công đúng phạm vi. Sau các lệnh bị chặn: đơn/phiếu vẫn pending, số yêu cầu không tăng, không có movement trái quyền. | `remainingAuthSecurityHttp.test.ts`: thêm 1 ca, HTTP/middleware/JWT/MySQL thật |
| ORG02 | Hai request HTTP đồng thời liên kết cùng tài khoản vào hai nhân viên: 200/409, chỉ một chủ liên kết; gửi lại cùng liên kết thành công; quản lý không có quyền toàn cục bị chặn. | Cùng file trên: thêm 1 ca, DB thật |
| AORD02/PAY04/PAY05 | Hủy đơn tranh chấp callback thành công/thất bại; callback thành công muộn chạy trước, sau hoặc đồng thời với hủy. Kiểm tiền `90.0000`, hold/voucher, tồn vật lý, replay, history/outbox/actor/reason, không phát sinh movement/refund tự động. | `databaseV2PaidHoldLifecycle.test.ts`: thêm 5 ca, tổng 16; transaction MySQL và xác thực HMAC thật với khóa giả dành cho test |

Tổng mới: **15 ca web + 7 ca API** so với 414/701 của ngày 19/10. Một số ca xác nhận hành vi đã đúng; chỉ các lỗi tái hiện được mới sửa production. Không đổi API, schema, quyền, dependency, cấu hình triển khai hoặc chính sách hoàn tiền.

## File production của lượt bổ sung

- `apps/web/src/components/ManageBanners/ManageBanners.tsx`: cập nhật danh sách khi stale delete và đóng đúng hộp xác nhận.
- `apps/web/src/pages/CategoryPage/Category.tsx`: stale delete tải lại và giữ ngữ cảnh hộp mới.
- `apps/web/src/pages/StockRequestAdminPage/StockRequestAdminPage.tsx`: chặn lệnh đồng thời bằng ref, giữ hộp xác nhận mới, tải lại khi conflict, giới hạn lý do từ chối.
- `apps/web/src/pages/StockRequestPage/StockRequestPage.tsx`: tách kết quả lưu khỏi lỗi đọc lại, tải lại khi conflict, giữ bản nhập và khóa sửa khi trạng thái hiện tại không còn cho phép.
- `apps/web/src/components/admin/OrganizationAssignments.tsx`: chặn gửi lặp, tách lưu thành công khỏi đọc thất bại, thêm nút thử lại chỉ đọc, giữ thao tác mới khi phản hồi cũ về.

## Hạ tầng và kết quả

MySQL local Docker cổng 4306, database và migration target đều là `sale_and_managements_db_test`; bật `RUN_DATABASE_V2_TESTS=true`, `RUN_INFRASTRUCTURE_TESTS=true`. Không dùng database kinh doanh. Provider ngoài không được gọi.

- API đầy đủ: **708/708 pass, 0 failed, 0 skipped**, báo cáo `.local-runtime/remaining-continuation-full-api.json`.
- Hồi quy web tập trung cùng các test tổ chức liên quan: **29/29 pass**, báo cáo `.local-runtime/remaining-continuation-admin-final.json`.
- Web đầy đủ: **429/429 pass, 112 file, 0 failed, 0 skipped; lệnh exit0**, báo cáo `.local-runtime/remaining-continuation-full-web.json`.
- `npm run typecheck`: pass API thường/strict và web.
- `npm run build`: pass; cảnh báo React chunk khoảng 530 kB đã tồn tại.
- `git diff --check`: pass; kiểm lại sau khi hoàn tất tài liệu.

Lệnh web: `npm test --workspace @sales/web -- --maxWorkers=1 --reporter=json --outputFile=../../.local-runtime/remaining-continuation-full-web.json`.

Lệnh API: `npm test --workspace @sales/api -- --testTimeout=30000 --hookTimeout=60000 --reporter=json --outputFile=../../.local-runtime/remaining-continuation-full-api.json` với các biến test DB và hạ tầng nói trên.

Báo cáo RED/GREEN trong `.local-runtime/remaining-continuation-admin*`, `remaining-stock-boundary-red.json`, `remaining-manager-assignment-red.json` ghi lại lỗi trước sửa. Lượt web đầy đủ trước bản sửa cuối có 427 pass/2 fail đúng hai lỗi phân công quản lý; đó là bằng chứng lịch sử, không phải kết quả cuối. Không bỏ hoặc vô hiệu test để đạt kết quả.

Lượt đầy đủ dùng đồng thời reporter mặc định và JSON có 429/429 assertion pass nhưng exit1 do lỗi Vitest worker `Timeout calling "onTaskUpdate"`. Giữ báo cáo `.local-runtime/remaining-continuation-web-rpc-error.json`, không gọi lượt đó là thành công toàn bộ. Chạy lại với reporter JSON như lệnh chuẩn, sau khi dừng server tạm; không tăng timeout, không đổi test/source/config để bỏ qua lỗi. Lỗi được định vị ở RPC của runner; chưa đủ bằng chứng quy nguyên nhân gốc cho một thay đổi ứng dụng.

Lượt chạy lại kết thúc **exit0, 429/429 pass**. Lỗi RPC không tái hiện ở lượt này; giữ cả kết quả bất thường trước đó trong hồ sơ thay vì bỏ qua.

## Phần trình duyệt và phần còn lại

Đã chuẩn bị fixture riêng cho hai khách, hai quản lý và hai admin tại DB test. Trước gián đoạn, đã đăng nhập quản lý A và admin, đọc dashboard/list 105 đơn của A, tồn kho của A, mở bản chỉnh yêu cầu và tìm yêu cầu tương ứng ở hàng đợi admin. **Chưa gửi duyệt/sửa để hoàn tất hành trình hai phiên**. Sau gián đoạn tab trình duyệt thành trang lỗi kết nối; công cụ từ chối khôi phục URL lỗi. Người dùng chọn tiếp tục test tự động. Không dùng đường điều khiển khác để vượt chặn này.

1. **Browser nhiều phiên:** các tổ hợp sửa-vs-duyệt, dispatch hai nhân viên, khách B mở URL đơn của A, Back/bộ lọc, đổi phiên còn cần lượt trình duyệt thật. Test component/HTTP/DB đã ghi cụ thể ở bảng, không được gọi là bằng chứng toàn bộ hành trình browser. Fixture bổ sung chỉ nằm ở DB `_test`, giữ để chạy phần này sau; không xóa dữ liệu test không thuộc lượt này.
2. **Provider:** VNPay merchant/hash và Resend chưa cấu hình. Cloudinary/Gemini có cấu hình nhưng chưa được xác nhận là tài khoản test. Theo lựa chọn người dùng, không gửi email, thanh toán, upload hoặc gọi AI thật. Các callback có chữ ký trong test là mô phỏng local, không phải sandbox VNPay.
3. **Chính sách hủy/tiền:** callback thành công sau khi đơn đã hủy vẫn ghi nhận sự thật thanh toán nhưng không khôi phục đơn/hold/voucher đã giải phóng; cần đối soát vận hành theo chính sách hiện tại. Không tự thêm refund hoặc quyền khách hủy đơn.
4. **Idempotency khác tab/thiết bị:** tạo catalog/yêu cầu kho chưa có bảo đảm exactly-once từ máy chủ. Guard và marker hiện có chỉ hỗ trợ phạm vi đã ghi ngày 19/10. Cần thiết kế và duyệt riêng hợp đồng idempotency/schema nếu muốn mở rộng bảo đảm này.

**INFO02 đã loại khỏi phạm vi theo yêu cầu người dùng ngày 20/10/2026.** Không còn là việc chờ xử lý hoặc điều kiện hoàn tất. Nội dung Liên hệ/footer được giữ nguyên; báo cáo ngày 19/10 giữ phát hiện cũ làm lịch sử, không diễn giải việc bỏ case thành đã xác minh thông tin shop.

Đã dừng hai server test tạm (API8085, web5180); Docker hạ tầng được giữ chạy. Không điều khiển hoặc đóng các tab lỗi qua đường thay thế.

Nhánh `develop`; giữ toàn bộ thay đổi chưa commit từ trước. Không commit/push/PR/deploy. AI service không đổi, không chạy lại Python suite. Kết quả local tự động không đồng nghĩa đã hoàn thành 100% mọi case có prerequisite bên ngoài.
