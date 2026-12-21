# Review nghiệp vụ: 2026-12-17

Phạm vi: commit `6bf109b` trên `develop`. Review này đọc code theo **luồng nghiệp vụ**
(khách đặt → trả tiền → cửa hàng xử lý → giao → báo cáo). Review kỹ thuật trước đó nằm ở
[code-review-2026-12-17](code-review-2026-12-17.md).

Mỗi mục dưới đây đã đối chiếu với code. File được ghi theo đường dẫn trong `apps/api/src`.

## Tóm tắt

| Luồng | Kết luận |
| --- | --- |
| Checkout nhận tại cửa hàng | **Đúng và chặt.** Giá và tiền tính ở server; idempotency; khóa hàng theo thứ tự; voucher kiểm đủ cửa sổ thời gian, kênh, chi nhánh, đơn tối thiểu, quota |
| Thanh toán VNPay | **Đúng.** Kiểm chữ ký, số tiền, trùng giao dịch; IPN idempotent; không mở attempt thứ hai khi kết quả chưa rõ |
| Giữ hàng (reservation) | **Đúng.** 15 phút; không hết hạn khi còn payment đang chờ; đơn đã trả đủ vẫn xác nhận được dù quá hạn |
| Xác nhận / hủy đơn | Đúng cho phạm vi hiện tại, **nhưng vòng đời dừng ở "đã xác nhận"** (B1) |
| Đơn bỏ dở | **Sai nghiệp vụ** (B2) |
| Đơn đã trả tiền nhưng không bán được | **Không có lối ra** (B3) |
| Dashboard doanh thu | **Luôn bằng 0** (B4) |
| Phân quyền | Thiết kế tốt (quyền đọc lại từ DB mỗi request), nhưng seed chỉ cấp quyền cho SUPER_ADMIN (B6) |

## Lỗ hổng nghiệp vụ

### <a id="b1"></a>B1. Chưa có bước giao hàng / hoàn tất đơn (Nghiêm trọng)

- Không có code nào chuyển `fulfillment_status` sang `preparing`, `ready_for_pickup` hay
  `fulfilled`, hay chuyển `status` sang `completed`. Admin web chỉ cho
  `PENDING → CONFIRMED | CANCELLED` (`ManageOrders.tsx: allowedAdminTransitions`).
- `consumeOrderReservation` (trừ `inventories.stock`, ghi `inventory_movements`) và
  `InventoryReservationConsumeV2Service` đã được viết nhưng **không route nào gọi**.
- Hệ quả:
  - Tồn kho thực không bao giờ giảm khi bán.
  - Hold đã xác nhận nằm `active` mãi. Số khả dụng (`stock − hold`) vẫn đúng, nhưng số `stock`
    admin nhìn thấy bị sai so với hàng trên kệ.
  - Không đơn nào "hoàn tất", không có mốc để mở đánh giá sản phẩm, đổi trả hay tính doanh thu.
- Đề xuất: thêm `POST /order/:id/ready` (→ `ready_for_pickup`, báo khách) và
  `POST /order/:id/handover` (→ `fulfilled` + `completed`, gọi `consumeOrderReservation` cho
  từng dòng, cùng một transaction, ghi `order_status_history` và outbox).

### <a id="b2"></a>B2. Đơn bỏ dở giữ voucher của khách mãi mãi (Cao)

- Worker hết hạn (`inventory-reservation-expiry-v2.repository.ts`) chỉ đổi reservation sang
  `expired`. Đơn vẫn `pending`, và `voucher_redemptions` vẫn `reserved`.
- Quota voucher đếm cả `reserved` (`voucher-claim-v2.repository.ts`). Vì vậy:
  - Khách đặt đơn có voucher giới hạn 1 lần/người rồi không trả tiền → **không dùng lại được
    voucher đó**.
  - Voucher có tổng quota bị "ăn" bởi các đơn bỏ dở.
- Khách không tự hủy được (chỉ nhân viên). Không có job tự hủy đơn quá hạn.
- Đề xuất: khi mọi hold của đơn chưa trả tiền đã hết hạn, worker tự hủy đơn trong cùng
  transaction: đơn → `cancelled`, voucher `release`, ghi lịch sử với actor hệ thống. Có thể dùng
  lại logic của `order-cancellation-v2.repository.ts`. Cho khách tự hủy đơn `pending` chưa trả.

### <a id="b3"></a>B3. Đơn đã trả tiền không hủy được, không hoàn tiền được (Cao)

- Hủy đơn yêu cầu mọi payment ở trạng thái `failed`/`cancelled`. Đơn đã trả thì luôn trả về
  `payment_unresolved`.
- Bảng `refunds`/`returns` có trong schema nhưng **chưa có API**.
- Tình huống thật: khách đã trả VNPay, hàng hư hoặc chi nhánh đóng cửa. Nhân viên không có
  thao tác nào trong hệ thống, và tiền của khách bị treo.
- Đề xuất tối thiểu:
  - Cho phép "hủy + tạo yêu cầu hoàn tiền" (refund `pending`) với quyền `refund.approve.global`.
  - Hoàn tiền thủ công trên cổng VNPay rồi đánh dấu `completed` trong hệ thống.
  - API hoàn tiền tự động của VNPay làm sau.

### <a id="b4"></a>B4. Doanh thu trên dashboard luôn bằng 0 (Cao, hệ quả của B1)

- `dashboard-mappers.ts` và `RevenueChart.tsx` chỉ cộng đơn `COMPLETED`, mà không đơn nào đạt
  trạng thái này.
- Doanh thu còn được tính **ở trình duyệt** từ danh sách đơn đã tải. Khi số đơn lớn, cách này
  chậm và sai nếu danh sách bị phân trang.
- Đề xuất: endpoint báo cáo phía server (`GET /reports/revenue?from&to&branchId`) tổng hợp
  bằng SQL. Chốt với PO thế nào là "doanh thu": đơn đã thanh toán, đã xác nhận hay đã giao.

### B5. Nhân viên không biết khi khách đã trả tiền (Trung bình)

- IPN VNPay cập nhật `payments` nhưng **không ghi outbox event**. Không có thông báo hay socket
  tới chi nhánh; đơn đã trả vẫn hiện "Chờ xác nhận" giống đơn chưa trả.
- Đề xuất:
  - Ghi `payment.completed` vào outbox trong transaction IPN, rồi đẩy thông báo cho chi nhánh.
  - Hiển thị trạng thái thanh toán trên danh sách đơn admin.
  - PO có thể cân nhắc tự xác nhận đơn khi đã trả đủ.

### <a id="b6"></a>B6. Năm vai trò nội bộ không có quyền nào (Trung bình, đã nêu ở review trước)

- `seed.ts` chỉ gán permission cho `SUPER_ADMIN`.
- Hệ quả: BRANCH_MANAGER, SALES_STAFF, … đăng nhập được nhưng gần như mọi API trả 403.
- Đề xuất: chốt ma trận trong [roles-and-permissions](../product/roles-and-permissions.md) rồi
  seed theo ma trận đó.

### B7. Khách không biết vì sao checkout thất bại (Trung bình)

- Hết hàng, sản phẩm ngừng bán, chi nhánh không hợp lệ và voucher không hợp lệ đều trả cùng
  `409 "Checkout cannot be completed"`. Web hiện một thông báo chung.
- Đề xuất: trả mã lỗi cụ thể (`insufficient_stock`, `voucher_not_eligible`, …) trong envelope để
  web hiện đúng hướng dẫn ("giảm số lượng", "bỏ voucher"). Đây không phải thông tin nhạy cảm.

### B8. Nhỏ hơn

- Checkout không kiểm loại chi nhánh. `branches.type` có `central` (kho tổng) nhưng khách vẫn
  chọn nhận tại đó được nếu biết ID. Nên chỉ cho chọn chi nhánh `branch`.
- Số điện thoại người nhận chỉ kiểm độ dài (≤ 30), không kiểm định dạng VN.
- Voucher giảm 100% tạo đơn 0đ: không cần VNPay và hold không hết hạn. Hợp lệ, nhưng cần PO
  xác nhận đây là chủ ý.

## Bảo mật và best practice

### <a id="s1"></a>S1. Token nằm trong `sessionStorage` (Trung bình)

- API đặt cookie `httpOnly`, nhưng middleware HTTP chỉ đọc header `Authorization: Bearer`. Web
  lấy token từ body đăng nhập, lưu vào `sessionStorage` và gửi qua header. Cookie `httpOnly`
  chỉ Socket.IO dùng.
- Hệ quả: nếu có XSS, script đọc được token. Cookie `httpOnly` hiện không bảo vệ gì cho HTTP.
- Đề xuất: chọn **một** cách.
  - (a) Chỉ dùng cookie `httpOnly`: middleware đọc cookie, bỏ token khỏi body, thêm chống CSRF
    (`sameSite=strict` hoặc double-submit token).
  - (b) Giữ Bearer và bỏ cookie.
  - Với web bán hàng, nên chọn (a) kèm refresh token.
- Tài liệu cũ ghi "JWT trong cookie `httpOnly`" là **sai so với code** và đã được sửa trong lần
  này.

### S2. Đăng nhập chỉ giới hạn theo IP (Thấp → Trung bình)

- Giới hạn là 10 lần/phút/IP. Chưa khóa theo tài khoản, nên tấn công dò mật khẩu từ nhiều IP
  vào một tài khoản vẫn được.
- Đề xuất: thêm bộ đếm theo `email/username` (ví dụ 5 lần sai trong 15 phút → chờ hoặc cần
  reCAPTCHA).

### Điểm làm tốt (nên giữ)

- Tiền tính bằng `BigInt` theo đơn vị nhỏ nhất; phân bổ giảm giá theo phần dư lớn nhất.
- Khóa hàng theo thứ tự cố định (order → voucher → payment → inventory), có retry khi deadlock.
- Idempotency cho checkout, giữ hàng, IPN và trừ kho.
- Quyền đọc lại từ DB mỗi request, nên khóa tài khoản có hiệu lực ngay.
- Outbox cho sự kiện, không gọi provider bên ngoài khi đang giữ khóa DB.

## Thứ tự nên làm

1. **B1 + B4**: bước giao hàng/hoàn tất và báo cáo doanh thu phía server. Không có bước này thì
   hệ thống chưa bán hàng trọn vòng.
2. **B2**: tự hủy đơn bỏ dở và nhả voucher.
3. **B6**: seed ma trận quyền, để nhân viên chi nhánh dùng được.
4. **B3 + B5**: hủy có hoàn tiền thủ công; báo nhân viên khi khách đã trả.
5. **S1**: thống nhất cách giữ token, kèm refresh token (PRD câu hỏi mở 4).
6. B7, S2, B8.

## Cách review khi code cập nhật liên tục

- Làm trên nhánh tính năng → PR vào `develop`. CI chạy typecheck, unit và integration test
  (cần MySQL/Redis).
- Mỗi PR chạy `/code-review` trong Claude Code. Tính năng mới cần thêm tiêu chí chấp nhận vào
  `docs/specs/*` trước khi code.
- Khi đóng một mục ở trên, ghi lại trong file này (hoặc file review mới có ngày) để theo dõi.
