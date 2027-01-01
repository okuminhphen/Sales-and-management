# PRD: HappyShop

Cập nhật: 2026-12-17 · Phiên bản: 1.0 (dựng lại từ code Database V2 revision 4)
Liên quan: [Brief](brief.md) · [Vai trò](roles-and-permissions.md) · [Spec](../specs/README.md)

## 1. Mục tiêu

Cung cấp một hệ thống bán lẻ thời trang đa chi nhánh gồm storefront cho khách, trang quản
trị cho nhân viên theo phạm vi chi nhánh, và trợ lý AI tư vấn sản phẩm, với tồn kho và
thanh toán nhất quán. Chỉ số thành công xem [Brief](brief.md#mục-tiêu-và-chỉ-số-thành-công-đề-xuất-cần-po-chốt).

## 2. Persona

| Persona | Kênh | Nhu cầu chính |
| --- | --- | --- |
| Khách vãng lai | Web | Xem/tìm sản phẩm, giỏ hàng tạm, hỏi bot |
| Khách hàng (CUSTOMER) | Web | Mua, thanh toán, theo dõi đơn, đánh giá, yêu thích |
| Quản trị (SUPER_ADMIN) | Admin | Cấu hình toàn hệ thống |
| Quản lý chi nhánh | Admin | Nhân sự, kho, đơn trong chi nhánh |
| Nhân viên bán hàng/kho/CSKH | Admin | Tác vụ theo quyền được cấp |

## 3. Danh mục tính năng

Trạng thái: **Có** = chạy end-to-end · **Một phần** = backend hoặc UI chưa đủ ·
**Tắt** = có chủ đích ẩn/đóng · **Chưa có** = chưa làm. Ưu tiên: P0 bắt buộc cho phát
hành, P1 quan trọng, P2 có thì tốt.

### 3.1 Khách hàng

| ID | Tính năng | Ưu tiên | Trạng thái | Spec |
| --- | --- | --- | --- | --- |
| C-01 | Đăng ký email + OTP + reCAPTCHA | P0 | Có | [auth-account](../specs/auth-account.md) |
| C-02 | Đăng nhập/đăng xuất email-mật khẩu | P0 | Có | [auth-account](../specs/auth-account.md) |
| C-03 | Hồ sơ, đổi mật khẩu | P1 | Có | [auth-account](../specs/auth-account.md) |
| C-04 | Đăng nhập Google/Facebook | P2 | Tắt (thiếu account-linking an toàn) | [auth-account](../specs/auth-account.md) |
| C-05 | Trang chủ, banner, danh mục | P0 | Có | [catalog](../specs/catalog.md) |
| C-06 | Danh sách/tìm/lọc/sắp xếp/phân trang sản phẩm | P0 | Có | [catalog](../specs/catalog.md) |
| C-07 | Chi tiết sản phẩm, size/biến thể, tồn kho theo chi nhánh | P0 | Có | [catalog](../specs/catalog.md) |
| C-08 | Giỏ hàng (khách vãng lai lưu local, gộp khi đăng nhập) | P0 | Có | [cart-checkout](../specs/cart-checkout.md) |
| C-09 | Voucher khi checkout | P1 | Có | [cart-checkout](../specs/cart-checkout.md) |
| C-10 | Checkout nhận tại cửa hàng | P0 | Có | [cart-checkout](../specs/cart-checkout.md) |
| C-11 | Checkout giao hàng tận nơi (GHN) | P0 | **Một phần**: có service tạo shipment + API địa chỉ, chưa mở luồng checkout | [orders-fulfillment](../specs/orders-fulfillment.md) |
| C-12 | Thanh toán VNPay, COD | P0 | Có (VNPay); COD đi kèm giao hàng | [payment-vnpay](../specs/payment-vnpay.md) |
| C-13 | Trạng thái thanh toán realtime | P1 | Có | [payment-vnpay](../specs/payment-vnpay.md) |
| C-14 | Lịch sử và chi tiết đơn | P0 | Có | [orders-fulfillment](../specs/orders-fulfillment.md) |
| C-15 | Khách tự hủy đơn | P1 | **Chưa có**: hiện chỉ nhân viên hủy | [orders-fulfillment](../specs/orders-fulfillment.md) |
| C-16 | Đánh giá sản phẩm (1–5 sao), sửa/xóa của mình | P1 | Có | [engagement](../specs/engagement.md) |
| C-17 | Yêu thích, ghi nhận lượt xem | P2 | Có | [engagement](../specs/engagement.md) |
| C-18 | Thông báo trong app | P1 | Có | [engagement](../specs/engagement.md) |
| C-19 | Chatbot AI tư vấn sản phẩm | P1 | Có | [ai-chatbot](../specs/ai-chatbot.md) |
| C-20 | Gợi ý sản phẩm tương tự / cá nhân hóa | P2 | Có | [ai-chatbot](../specs/ai-chatbot.md) |
| C-21 | Chat với nhân viên | P2 | Có [API hộp thư](../../specs/041-shop-inbox/spec.md), chưa bật chuyển người từ bot | [conversation](../specs/conversation.md) |
| C-22 | Trả hàng/hoàn tiền | P2 | **Chưa có** (schema `returns`, quyền `refund.approve.global` đã có) | [orders-fulfillment](../specs/orders-fulfillment.md) |

### 3.2 Quản trị và vận hành

| ID | Tính năng | Ưu tiên | Trạng thái | Spec |
| --- | --- | --- | --- | --- |
| A-01 | Đăng nhập backoffice | P0 | Có | [auth-account](../specs/auth-account.md) |
| A-02 | Dashboard doanh thu, trạng thái đơn | P1 | Có | [organization-admin](../specs/organization-admin.md) |
| A-03 | Quản lý sản phẩm, biến thể, ảnh | P0 | Có | [catalog](../specs/catalog.md) |
| A-04 | Quản lý danh mục, size, banner | P0 | Có | [catalog](../specs/catalog.md) |
| A-05 | Voucher | P1 | [API quản lý theo shop](../../specs/040-shop-vouchers/spec.md) đã có, chờ giao diện quản trị | [cart-checkout](../specs/cart-checkout.md) |
| A-06 | Xem đơn toàn hệ thống / theo chi nhánh | P0 | Có | [orders-fulfillment](../specs/orders-fulfillment.md) |
| A-07 | Xác nhận đơn, hủy đơn (nhân viên) | P0 | Có | [orders-fulfillment](../specs/orders-fulfillment.md) |
| A-08 | Tồn kho theo chi nhánh, điều chỉnh | P0 | Có | [inventory-transfer](../specs/inventory-transfer.md) |
| A-09 | Yêu cầu nhập kho và duyệt | P0 | Có | [inventory-transfer](../specs/inventory-transfer.md) |
| A-10 | Phiếu chuyển kho: duyệt → xuất → nhận → chênh lệch | P0 | Có | [inventory-transfer](../specs/inventory-transfer.md) |
| A-11 | Chi nhánh, quản lý chi nhánh | P0 | Có (không xóa chi nhánh) | [organization-admin](../specs/organization-admin.md) |
| A-12 | Nhân viên: tạo, sửa, chuyển chi nhánh, cấp tài khoản | P0 | Có | [organization-admin](../specs/organization-admin.md) |
| A-13 | Vai trò và quyền | P0 | Có | [roles-and-permissions](roles-and-permissions.md) |
| A-14 | Quản lý tài khoản khách hàng | P2 | Tắt (chờ policy V2) | [organization-admin](../specs/organization-admin.md) |
| A-15 | Bán tại quầy (POS) | — | Đã gỡ khỏi phạm vi | — |

## 4. Yêu cầu phi chức năng

| Nhóm | Yêu cầu |
| --- | --- |
| Bảo mật | JWT HS256 tối đa 15 phút trong `sessionStorage`, gửi bằng `Authorization`. Gia hạn trong 2 giờ từ lần cấp gần nhất và tối đa 12 giờ từ đăng nhập. Phân quyền đọc lại từ DB mỗi request; DTO Zod `.strict()`; rate limit Redis cho auth, chat, địa chỉ; không log PII/secret. Chi tiết: [security](../quality/security.md) |
| Toàn vẹn dữ liệu | Tiền `DECIMAL(19,4)`, ID `BIGINT` serialize chuỗi; mutation đơn/kho/thanh toán dùng transaction, row lock, idempotency key; event qua transactional outbox |
| Hiệu năng | API p95 < 300 ms cho đọc catalog; chat AI timeout `AI_SERVICE_TIMEOUT_MS` (mặc định 10 s); upload tối đa 1 MB JSON |
| Sẵn sàng | Web/API/AI/worker scale độc lập; API fail-closed khi schema sai revision |
| Quan sát | Log JSON có `X-Request-ID` xuyên API→AI; lỗi dependency có log `application.dependency_failed` |
| Khả dụng UI | Responsive desktop/mobile, WCAG 2.1 AA cho form và điều hướng; xem [design](../design/design-system.md) |
| Ngôn ngữ | Giao diện tiếng Việt; tiền VND |

## 5. Phụ thuộc bên ngoài

VNPay (thanh toán), GHN (địa chỉ, vận chuyển), Resend (email OTP), Google reCAPTCHA v3,
Cloudinary (ảnh), Gemini (LLM + embedding), Qdrant (vector), RabbitMQ, Redis, PostgreSQL 17.

## 6. Câu hỏi mở / quyết định cần PO

1. **Ma trận quyền mặc định**: quản lý chi nhánh, nhân viên bán hàng và nhân viên kho đã có quyền tối thiểu.
   Chăm sóc khách hàng và các quyền còn lại chưa cấp; cần chốt bảng trong [roles-and-permissions](roles-and-permissions.md#ma-trận-đề-xuất-cần-chốt).
2. **Giao hàng tận nơi (C-11)** có phải P0 cho bản phát hành đầu không? Hiện khách chỉ đặt nhận tại cửa hàng.
3. **Khách tự hủy (C-15)**: cho phép khi `pending` và chưa thanh toán?
4. **Đã chốt ngày 2026-12-27.** Tự gia hạn khi còn làm việc, giới hạn nghỉ 2 giờ và tổng tuổi phiên 12 giờ. Xem [ADR-0008](../adr/0008-session-renewal.md).
5. **Voucher (A-05)**: có cần màn hình tạo/sửa voucher không?
6. **Đơn nhận tại cửa hàng trả tiền khi nhận**: hiện xác nhận đơn yêu cầu payment `completed`
   đủ tổng tiền, nên chỉ đơn đã trả VNPay mới xác nhận được. Cần luồng ghi nhận thanh toán
   tiền mặt tại quầy hoặc chỉ cho phép trả trước?
7. **Đánh giá**: có bắt buộc đã mua mới được đánh giá không?
8. Chỉ số thành công và ngưỡng trong brief.

## 7. Lộ trình đề xuất

| Giai đoạn | Nội dung |
| --- | --- |
| Now | Đã có gia hạn phiên. Còn chốt ma trận quyền và khách tự hủy đơn |
| Next | Checkout giao hàng GHN + COD; quản lý voucher |
| Later | Trả hàng/hoàn tiền; handoff chat cho nhân viên; Google OAuth có account-linking |
