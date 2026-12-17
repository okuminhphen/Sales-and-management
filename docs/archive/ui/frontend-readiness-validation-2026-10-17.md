# Frontend/API readiness — 2026-10-17

Checkpoint sửa FR01–FR09 đã được duyệt sau audit ngày 16/10. Các luồng dưới đây
đã sẵn sàng kiểm thử local; chưa phải xác nhận đủ mọi nghiệp vụ production.

## Kiểm chứng lại sau gián đoạn — 18/10

- Web full **268/268**, 80 file; root typecheck/build và diff check đều đạt.
  Backend gate cuối vẫn **675/675**, 162 file, zero skip.
- Dọn đúng fixture DB `frontend_audit_746820350242f1fa_test` sau khi xác nhận
  owner process không còn và cổng test trống; không sửa DB chính.
- Audit chỉ đọc DB chính: 49 bảng/487 cột/104 FK/65 CHECK/49 model/6 migration;
  không drift/orphan/invariant violation. Vẫn 2 account, 1 customer, 1 branch,
  6 product, 24 variant/inventory/movement; không có order/payment/cart mới.
- Đã mở lại Web/API local bằng cấu hình dự án: cổng 3000/8080 đều HTTP200;
  payment-capabilities báo vnPayEnabled=false. Không tự cấu hình provider hoặc
  bật worker ghi dữ liệu chính để làm bài test qua.
- UI refresh và các bản sửa vẫn nằm trong working tree develop; chưa commit/push
  checkpoint frontend. Phần audit trước sửa đã có trên remote ở a0b103a.

## Đã sửa

- Tách customer/admin Axios, chốt token khi request bắt đầu; 401 chỉ xóa đúng
  phiên. Redux xóa dữ liệu riêng và bỏ response của phiên cũ khi đổi tài khoản.
- Sửa tên nhân viên không ghi null vào salary/hiredAt. Form giữ controlled inputs.
- CUSTOMER đọc own orders bằng vai trò hiện có trong DB, không có global access,
  không cần blanket permission backfill. Bỏ nút own-cancel dành cho nhân viên.
- Payment result đọc payment/refund facts sau kiểm tra quyền đơn. Query giả
  thành công không báo paid. Browser return xác minh rồi chuyển về UI; IPN ghi
  nhận thanh toán. Chưa cấu hình provider thì khóa checkout, không tạo hold.
- Checkout lưu key/receipt/draft không chứa tên/SĐT theo customer. Mất receipt
  sau khi server cập nhật giỏ vẫn retry cùng key, khách nhập lại người nhận.
  Lỗi mạng/503/idempotency conflict giữ trạng thái chưa rõ; definite server
  rejection cho phép sửa input. Có kiểm tra đơn đã paid/hủy trước khi đặt mới.
- Guest merge đọc đủ các trang, lưu target trước mutation, giữ dòng chưa ACK,
  dừng khi đổi phiên và dọn tiến độ từng dòng. Chat giữ draft đến HTTP ACK,
  retry cùng clientMessageId, bỏ history/socket/ACK của khách cũ.
- Product/order/branch/employee/stock/transfer/cart không âm thầm dừng ở 100 dòng;
  kiểm tra metadata/tổng đầy đủ và không trả một phần khi lỗi. Bỏ eager variants
  trên catalog list; editor/detail mới tải. Kho hiện stock/reserved/available.
- Transfer UI có dispatch, nhận đủ, biên bản thiếu/hỏng, duyệt khác người ghi;
  giữ guard backend. Nối menu RolePage, manager assignment, employee account link/
  unlink/transfer, notification list/cursor/read theo từng phiên. Assignment không
  tự cấp vai trò. Socket Redis subscriber có error handler khi ngắt kết nối.

## Contract bổ sung

Dưới `/api/v1`:

| Endpoint | Hành vi |
| --- | --- |
| `GET /payment-capabilities` | Public `EC:0,DT:{vnPayEnabled:boolean,payAtPickupEnabled:false}`, không lộ secrets |
| `GET /order/:orderId/payment-status` | JWT + quyền đọc đơn; `DT:{orderId,totalAmount,amountPaid,paymentStatus}`; ID/tiền là chuỗi V2 |
| `GET /payment-return` | Callback hợp lệ → 303 về frontend với orderId từ DB, không mutate/báo paid. Factory không cấu hình redirect giữ JSON cũ |

Status: unpaid/pending/partially_paid/paid/refunded. Amount paid là completed
payments trừ completed refunds; payment/refund chưa giải quyết giữ pending.
403/404 không lộ payment của đơn khác; 503 không được biến thành success.

## Đã kiểm chứng

- API **675/675**, **162 file**, zero skip, MySQL/Redis thật; bật cả
  RUN_DATABASE_V2_TESTS và RUN_INFRASTRUCTURE_TESTS, DB `_test` mới và đã dọn.
  Lượt đầu hai logger tests fail do harness đặt LOG_LEVEL=error; đổi sang info,
  chạy toàn bộ lại đạt.
- Web full **267/267**, **80 file**, `--maxWorkers=2`. Sau đó thêm regression
  gộp lại dòng đã ACK khi dòng khác thất bại; focused cart suite **12/12** đạt.
- Actual Web services → API → DB riêng **14/14**: 105 products/2 list requests
  thay vì 101; simultaneous sessions, own orders, register mới, cart/profile/chat,
  salary/hiredAt preservation, scoped denial, stock → approve → dispatch → receive,
  manager/employee assignments và notifications.
- Typecheck/build đạt; fixture Redis được chỉnh kiểu và API typecheck lại đạt.
  Còn warning React vendor chunk khoảng 530 kB và MemoryRouter future flags.
- Browser: login customer, variant/add-cart, cart empty, checkout disabled khi
  thiếu provider; fake success URL vẫn hiện chưa hoàn tất/đã trả 0. Admin dashboard
  đếm 105 products, menu vai trò và inbox empty state hoạt động.

## Cách test local

Docker infrastructure cần chạy. Hai terminal: `npm run dev:api` và
`npm run dev:web`. UI `http://localhost:3000`, admin `/admin/login`.

1. Customer login → cart/profile/orders. Login admin cùng browser rồi quay về
   customer; xác nhận hai phiên không ghi đè nhau.
2. Sửa tên nhân viên có salary/hiredAt rồi tải lại. Chi nhánh → chi tiết để phân
   công manager; mở hồ sơ để thử account link/transfer trên dữ liệu test.
3. Request kho → approve → dispatch → receive; thiếu/hỏng phải lập biên bản,
   dùng tài khoản khác có quyền duyệt. Sai quyền/số lượng phải báo lỗi.
4. Chưa cấu hình VNPay: checkout khóa, không tạo đơn. Có sandbox: thử IPN/return,
   refresh/mất response; chỉ DB facts quyết định paid.
5. Logout/account switch khi request chậm: không còn giỏ/đơn/chat/kho phiên cũ.

## Giới hạn

- FR05: truncation/N+1 đã sửa bằng đọc từng trang server để giữ UI lọc/KPI hiện có.
  UI vẫn lọc/paging trong bộ nhớ; full server filtering/sorting chưa xong. Helper
  giới hạn 1.000 trang, báo lỗi nếu vượt hoặc tổng thay đổi. Chưa có SLA/load test.
- Chưa có VNPay sandbox để kiểm chứng giao dịch trọn vòng; upload/AI provider thật,
  full mobile/accessibility/cross-tab/concurrency matrix chưa chạy.
- Handover/completion, đối soát unknown payment, delivery/COD, returns/refunds,
  address CRUD, newsletter subscription, customer cancel vẫn là scope riêng.
- Không cam kết exactly-once guest merge khi thiếu server idempotency hoặc máy
  tắt giữa các lần ghi storage; unknown result cần kiểm tra giỏ máy chủ.
- Không đổi schema/dependencies/reset DB để pass. UI refresh có trước vẫn giữ
  trong working tree; chưa gộp/push phần UI lên remote.
