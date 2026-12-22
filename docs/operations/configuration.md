# Cấu hình và biến môi trường

Cập nhật: 2026-12-22. Danh sách đầy đủ nằm trong `.env.example` và `.env.production.example`. API kiểm tra biến khi khởi động và dừng nếu thiếu biến bắt buộc.

## Quy tắc

- Giá trị thật chỉ nằm trong `.env` trên máy hoặc secret store của server. Hai file `*.example` chỉ chứa giá trị mẫu.
- Biến bắt đầu bằng `VITE_` được đóng vào bundle Web và ai cũng đọc được. Không đặt secret ở đó.
- Thêm biến mới thì sửa cả `.env.example`, `.env.production.example` nếu production cần, và env schema.
- Cờ `V2_MIGRATIONS_ENABLED` chỉ bật khi chạy migration, không để thường trực.

## Email (Resend), OTP và reCAPTCHA

- **Hạ tầng email**: Sử dụng official SDK của **Resend** theo kiến trúc Ports-and-Adapters (`EmailSender` port và `ResendEmailAdapter`).
- **Biến môi trường**:
  - `EMAIL_PROVIDER`: `resend` (mặc định) hoặc `test` (dùng trong kiểm thử không gửi mail thật).
  - `RESEND_API_KEY`: API key từ Resend dashboard (bắt buộc trong production).
  - `EMAIL_FROM`: Địa chỉ người gửi (mặc định `HappyShop <onboarding@resend.dev>`).
  - `OTP_HMAC_SECRET`: Khóa bí mật dùng để tạo HMAC-SHA256 digest của mã OTP (tối thiểu 16 ký tự; bắt buộc thiết lập chuỗi mạnh trong production).
  - `EMAIL_TIMEOUT_MS`: Thời gian chờ tối đa khi gửi email (mặc định `5000ms`).
  - `EMAIL_VERIFICATION_ENABLED`: Bật bắt buộc OTP email ở API; mặc định `true` và không thể tắt trong production.
  - `VITE_EMAIL_VERIFICATION_ENABLED`: Điều khiển bước OTP trên web; phải đồng bộ với API.
  - `RECAPTCHA_ENABLED`: Bật kiểm tra reCAPTCHA tại API; local mặc định `false`, production bắt buộc là `true`.
  - `RECAPTCHA_SECRET_KEY`: Secret key chỉ đặt ở API; không đưa vào frontend hoặc Git.
  - `RECAPTCHA_MIN_SCORE`: Ngưỡng điểm v3 tối thiểu, mặc định `0.5`.
  - `RECAPTCHA_ALLOWED_HOSTNAMES`: Danh sách hostname được phép, phân tách bằng dấu phẩy; production nên cấu hình hostname thật.
  - `RECAPTCHA_TIMEOUT_MS`: Timeout gọi Google siteverify, mặc định `5000ms`.
  - `VITE_RECAPTCHA_SITE_KEY`: Site key public được đóng vào frontend tại build-time. Để trống đồng nghĩa frontend không mount provider.
- **Quy trình xác minh OTP đăng ký**:
  1. Người dùng nhập thông tin đăng ký tại trang web.
  2. Nếu reCAPTCHA bật, frontend lấy token v3 action `register` mới và gửi cùng email tới `POST /api/v1/auth/email-verification/challenges`.
  3. API tự xác minh token với Google (action, score, hostname); chỉ khi hợp lệ mới tạo challenge và gửi mã OTP 6 số. Gửi lại OTP cũng bắt buộc token mới.
  4. Mã OTP được lưu dưới dạng HMAC digest trong Redis (TTL 300 giây / 5 phút, cooldown gửi lại 60 giây, tối đa 5 lần thử sai).
  5. Người dùng nhập OTP; frontend gọi `POST /api/v1/auth/email-verification/challenges/:challengeId/verify` để nhận `verificationToken` dùng 1 lần (TTL 600 giây).
  6. Frontend gọi `POST /api/v1/register` kèm `emailVerificationToken`. Backend claim token, tạo tài khoản và role trong transaction, sau commit mới finalize token.
  7. Email chào mừng được gửi mà không kèm mật khẩu thô của người dùng.

Để tập trung phát triển local mà không gọi dịch vụ ngoài, đặt `EMAIL_PROVIDER=test`,
`EMAIL_VERIFICATION_ENABLED=false`, `VITE_EMAIL_VERIFICATION_ENABLED=false`,
`RECAPTCHA_ENABLED=false` và `VITE_RECAPTCHA_SITE_KEY=`. Khi đó đăng ký tạo tài khoản trực tiếp,
không gửi email và không tạo OTP. Chế độ này chỉ hợp lệ ngoài production; production buộc bật lại
xác minh email và reCAPTCHA ở API, đồng thời cấu hình các biến frontend tương ứng.

## Chatbot và log

- Browser chỉ gọi `POST /api/v1/bot/chat`; không gọi trực tiếp FastAPI hoặc Gemini.
- API chuyển tiếp request tới `AI_SERVICE_URL/chat` với timeout `AI_SERVICE_TIMEOUT_MS` và
  header `X-Request-ID`; FastAPI giữ nguyên ID đó trong response/log để trace một lượt chat.
- API và AI ghi log JSON (không log body request); các key nhạy cảm như token, password và
  API key được che ở lớp logger.
- Chat public được rate limit bằng Redis qua `CHAT_RATE_LIMIT_MAX` và
  `CHAT_RATE_LIMIT_WINDOW_SECONDS`. Redis phải sẵn sàng trong production để giới hạn có hiệu
  lực giữa nhiều API replica.
