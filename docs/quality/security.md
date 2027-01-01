# Bảo mật

Cập nhật: 2026-12-24. Cách báo lỗ hổng: [SECURITY.md](../../SECURITY.md). Dữ liệu cá nhân: [data-privacy](data-privacy.md).

## Tài sản cần bảo vệ

Tài khoản và mật khẩu, dữ liệu cá nhân khách (email, SĐT, địa chỉ), tiền và trạng thái thanh
toán, tồn kho, quyền quản trị, secret (JWT, VNPay, Resend, GHN, Gemini, Cloudinary).

## Kiểm soát hiện có

| Rủi ro | Kiểm soát |
| --- | --- |
| Đánh cắp phiên | JWT trong `sessionStorage` sống tối đa 15 phút. Quyền được đọc lại từ DB khi gọi HTTP và xử lý lệnh Socket.IO. Kết nối đang mở được kiểm tra lại trong khoảng 30 giây. XSS trong tab có thể lấy JWT và gia hạn liên tiếp đến 12 giờ từ lúc đăng nhập, trừ khi đăng xuất có lưu thu hồi hoặc đổi mật khẩu. Xem [ADR-0008](../adr/0008-session-renewal.md). |
| Giả mạo token | HS256 cố định thuật toán khi ký và verify; issuer/audience; claims kiểm bằng Zod; production yêu cầu `JWT_SECRET` ≥ 32 ký tự |
| Leo thang quyền | Quyền đọc lại từ DB mỗi request; quyền theo chi nhánh; kiểm tra chính chủ |
| Lẫn dữ liệu giữa hai shop | Khóa ngoại ghép theo `store_id`, repository nhận `StoreScope`, dữ liệu shop khác trả như không tồn tại. CI đỏ khi một câu SQL được test chạy qua mà quên nêu shop. Sự kiện gửi đi nêu rõ shop. AI service từ chối lời gọi thiếu shop và lọc theo shop ở PostgreSQL và Qdrant. Mỗi kết nối Socket.IO thuộc một shop, tên phòng có shop. Đường dẫn `/shops/{slug}` tìm shop trước mọi route và phân giải quyền trong shop đó. Đường dẫn quản trị `/stores/{storeId}` chặn trước mọi route, chỉ người điều hành shop đi qua, và trả lời như nhau cho shop không tồn tại và shop của người khác. **Hạn chế:** mọi shop chung một origin, nên XSS ở một shop đọc được phiên của shop khác trong cùng tab |
| Brute force / spam | Rate limit Redis cho auth (fail-closed), OTP tối đa 5 lần sai, reCAPTCHA v3 |
| Mass assignment | Zod `.strict()`; client không gửi giá, customerId, trạng thái thanh toán |
| Giả mạo thanh toán | Chữ ký HMAC-SHA512 so sánh constant-time, đối soát số tiền, IPN idempotent, không lùi trạng thái `completed` |
| Upload độc hại | Giới hạn kích thước, kiểm magic bytes, lưu Cloudinary |
| Rò rỉ log | Logger che key nhạy cảm, email, OTP; không log body; bỏ stack ở production |
| Clickjacking/MIME sniff | `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy` |
| Lộ dịch vụ nội bộ | AI, PostgreSQL, Redis, Qdrant, RabbitMQ chỉ trong private network |

## Rủi ro còn mở

| Rủi ro | Mức | Đề xuất |
| --- | --- | --- |
| JWT đã cấp còn hiệu lực đến 15 phút | Trung bình | Đăng xuất đánh dấu `sid` trong Redis tới mốc 12 giờ. Đổi mật khẩu thay dấu HMAC. Cả hai chặn lần gia hạn tiếp theo bằng token cũ. Nếu Redis không ghi được khi đăng xuất, xem [runbook](../operations/runbook.md#sự-cố-thường-gặp). |
| API → AI không xác thực | Trung bình | Header token nội bộ |
| AI dùng chung user PostgreSQL với API | Trung bình | User chỉ-đọc riêng |
| Thiếu `Content-Security-Policy`, `Strict-Transport-Security` | Thấp | Đặt ở reverse proxy/Nginx |

## Checklist release

- [ ] Khách không thể liệt kê mã giảm giá. Danh sách yêu cầu quyền `voucher.manage.global` tại shop hoặc nền tảng.

- [ ] Không có secret trong Git (`.env*` bị ignore, trừ `*.example`).
- [ ] `npm audit --omit=dev` không còn high/critical chưa xử lý.
- [ ] `NODE_ENV=production`: env schema pass (JWT, OTP, VNPay, reCAPTCHA, email).
- [ ] HTTPS, HSTS, CSP ở proxy.
- [ ] Chỉ Web/proxy public; API qua proxy; AI/DB/Redis/broker private.
- [ ] Backup DB đã thử khôi phục.
