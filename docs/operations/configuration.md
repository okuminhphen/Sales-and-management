# Cấu hình và biến môi trường

Cập nhật: 2026-12-26. Danh sách đầy đủ nằm trong `.env.example` và `.env.production.example`. API kiểm tra biến khi khởi động và dừng nếu thiếu biến bắt buộc.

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

## VNPay của các shop

| Biến | Ý nghĩa |
| --- | --- |
| `PAYMENT_CONFIG_KEY` | Khóa để mã hóa chuỗi bí mật VNPay của mọi shop. 32 byte ngẫu nhiên, viết bằng base64. Trống thì chủ shop chưa kết nối được VNPay |
| `VNP_API_URL` | Địa chỉ API truy vấn giao dịch của VNPay. Production phải là HTTPS |
| `VNP_URL`, `VNP_RETURN_URL` | Trang thanh toán của VNPay, và địa chỉ VNPay đưa khách về. Địa chỉ IPN cho chủ shop lấy cùng gốc với `VNP_RETURN_URL` |
| `PAYMENT_RECONCILE_ENABLED` | `true` để chạy worker `payment:reconcile`. Worker dùng cùng bốn biến `PAYMENT_CONFIG_KEY`, `VNP_API_URL`, `VNP_TMN_CODE`, `VNP_HASH_SECRET` với API. Compose đã bật sẵn |
| `VNP_TMN_CODE`, `VNP_HASH_SECRET` | Tài khoản riêng của HappyShop. Đặt cả hai hoặc để trống cả hai. Shop khác không dùng được |

Tạo khóa:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

- **Sao lưu khóa này tách khỏi cơ sở dữ liệu.** Mất khóa thì mọi shop phải nhập lại, và khoản đang chờ phải đối soát tay ([ADR-0007](../adr/0007-shop-payment-secrets.md)).
- Đổi khóa: đặt `khóa mới,khóa cũ` rồi khởi động lại. Chuỗi cũ vẫn đọc được, chuỗi mới dùng khóa mới. Chỉ bỏ khóa cũ khi không còn dòng nào của `store_payment_configs` dùng nó. Tên khóa là phần thứ hai của `secret_ciphertext`.

## Chatbot và log

- Browser chỉ gọi `POST /api/v1/bot/chat`; không gọi trực tiếp FastAPI hoặc Gemini.
- API chuyển tiếp request tới `AI_SERVICE_URL/chat` với timeout `AI_SERVICE_TIMEOUT_MS` và
  header `X-Request-ID`; FastAPI giữ nguyên ID đó trong response/log để trace một lượt chat.
- API và AI ghi log JSON (không log body request); các key nhạy cảm như token, password và
  API key được che ở lớp logger.
- Chat public được rate limit bằng Redis qua `CHAT_RATE_LIMIT_MAX` và
  `CHAT_RATE_LIMIT_WINDOW_SECONDS`. Redis phải sẵn sàng trong production để giới hạn có hiệu
  lực giữa nhiều API replica.

## Trợ lý dựng cửa hàng

Tắt mặc định. Khi tắt, Studio vẫn tạo shop, gợi ý mẫu có sẵn, soạn và mở bán bình thường.

| Biến | Ở đâu | Ý nghĩa |
| --- | --- | --- |
| `STORE_ASSISTANT_ENABLED` | API, worker | Mở các đường của trợ lý. Cần `V2_STORE_STUDIO_ENABLED=true` |
| `AI_INTERNAL_TOKEN` | API, worker, AI | Khóa dùng chung giữa ba tiến trình. Production cần ít nhất 32 ký tự ngẫu nhiên |
| `GEMINI_MODEL` | AI | Model chat, mặc định `gemini-3.5-flash-lite`. Cần `GEMINI_API_KEY` |
| `STORE_ASSISTANT_MODEL` | AI | Model dựng shop, mặc định `gemini-3.5-flash-lite`. Cần `GEMINI_API_KEY` |
| `VITE_STORE_ASSISTANT_ENABLED` | Web, lúc build | Form tạo shop gửi mô tả tới AI và báo rõ điều đó |

- Worker chạy bằng `docker compose --profile store-assistant up -d`, hoặc `npm run store-assistant:work --workspace @sales/api`. Không có worker thì lượt tự thất bại sau hai phút.
- Hạn mức nằm trong code: 5 lượt tiếp nhận mỗi tài khoản mỗi giờ, 10 lượt thiết kế mỗi shop trong 24 giờ, 45 giây mỗi lượt. Redis hỏng thì lượt tiếp nhận bị từ chối.
- Phiên và phương án bị worker xóa sau 7 ngày.
