# Spec: Xác thực và tài khoản

Cập nhật: 2026-12-24 · Trạng thái: Đã triển khai · PRD: C-01…C-04, A-01
Code: `modules/identity-access`, `modules/auth/otp`, `security/v2-access-token.ts`

## 1. Mục tiêu

Khách đăng ký bằng email đã xác minh, đăng nhập an toàn và tự quản lý hồ sơ; nhân viên đăng
nhập backoffice với quyền theo chi nhánh.

## 2. User story

- Là khách, tôi đăng ký bằng email + mã OTP để tài khoản chắc chắn thuộc về tôi.
- Là khách, tôi đăng nhập, xem/sửa hồ sơ và đổi mật khẩu.
- Là nhân viên, tôi đăng nhập trang quản trị và chỉ thấy chức năng mình có quyền.
- Là chủ shop, tôi đăng nhập khu quản trị của shop mình từ lúc shop còn là bản nháp.

## 3. Luật nghiệp vụ

- **BR-1** Đăng ký 3 bước: tạo challenge (`POST /auth/email-verification/challenges`, cần
  reCAPTCHA v3 action `register` khi bật) → verify mã 6 số → `POST /register` kèm
  `emailVerificationToken`.
- **BR-2** OTP lưu dạng HMAC-SHA256 trong Redis: TTL 5 phút, gửi lại sau 60 giây, tối đa 5
  lần sai. Verification token dùng một lần, TTL 10 phút.
- **BR-3** Tạo account + customer + role `CUSTOMER` trong một transaction; token xác minh
  chỉ finalize sau commit. Email/username trùng trả 409.
- **BR-4** Production bắt buộc `EMAIL_VERIFICATION_ENABLED=true`, `RECAPTCHA_ENABLED=true`.
- **BR-5** Đăng nhập thành công phát JWT HS256 (15 phút, issuer/audience cố định), trả trong body
  (`DT.token`) và đặt thêm cookie `token` (`httpOnly`). Web lưu token trong `sessionStorage` và gửi
  header `Authorization: Bearer`; middleware HTTP chỉ đọc header này. Claims chỉ để nhận diện;
  quyền luôn đọc lại từ DB.
- **BR-6** `/login` (khách) và `/admin/login` (nhân viên) tách nhau; rate limit 10 lần/phút/IP,
  fail-closed khi Redis lỗi.
- **BR-7** Khách chỉ đọc/sửa hồ sơ và mật khẩu của chính mình: `:userId` trên URL phải trùng
  `customerId` trong access context, nếu không trả 403.
- **BR-8** Google/Facebook login đóng fail-closed cho tới khi có schema liên kết provider subject.
- **BR-9** Tài khoản dùng chung, hồ sơ khách thuộc từng shop. Đăng ký, đăng nhập và sửa hồ sơ chỉ đụng hồ sơ của shop
  trong địa chỉ, không nêu shop là `happyshop`. Không xác định được shop thì trả 503.
- **BR-10** Tài khoản khách đăng nhập đúng bằng email ở shop chưa từng dùng thì được tạo hồ sơ khách trống ở đó. Sai mật khẩu không tạo gì. Hồ sơ
  đã bị shop ngừng thì không được mở lại. Số điện thoại chỉ đăng nhập được ở shop đã lưu số đó. Shop đã đóng chỉ nhận khách đã có hồ sơ và không tạo hồ sơ mới.
- **BR-11** Phiên trên trình duyệt tách theo shop. Đăng xuất ở một shop không đăng xuất shop đã đăng nhập ở lần khác. Các khu quản trị mở từ **Cửa hàng của tôi**
  dùng chung một lần đăng nhập nên đóng cùng nhau. Xem [hợp đồng](../../specs/013-store-switcher/contracts/browser-session.md).
- **BR-12** Mỗi shop có khu quản trị riêng ở `/stores/{storeId}/admin`. Chỉ chủ và nhân viên của shop vào được, bằng form ở đó hoặc từ danh sách cửa hàng. Sai mật khẩu, không làm ở
  shop này và shop không tồn tại nhận cùng câu trả lời. `/admin` là của `happyshop`. Xem
  [hợp đồng](../../specs/008-store-scope-admin/contracts/admin-address.md).

- **BR-13** Mỗi lần đăng nhập có `sid`, `startedAt` và `passwordTag` từ chuỗi băm vừa được kiểm tra. Gia hạn giữ hai trường đầu, đọc lại quyền và dấu mật khẩu. JWT cũ thiếu các trường này chỉ dùng để truy cập trước khi hết hạn.
- **BR-14** Từ chối gia hạn khi đủ 2 giờ từ lúc cấp JWT hoặc 12 giờ từ lúc đăng nhập. Token cấp lại sống tối đa 15 phút, không vượt hạn 12 giờ. Giới hạn 10 lần/phút cho mỗi `sid`. Xem [ADR-0008](../adr/0008-session-renewal.md).
- **BR-15** Đổi mật khẩu trả `DT.token` mang dấu mới cho phiên có thể gia hạn. Đăng xuất nhận cả token vừa hết hạn và lưu thu hồi trong Redis đến mốc 12 giờ. Nếu Redis lỗi khi đăng xuất, trả 200 và ghi log phụ thuộc.

## 4. API

Các đường gia hạn dùng `Authorization: Bearer` dưới `/api/v1`, có thể thêm `/shops/{slug}` hoặc `/stores/{storeId}`. Thành công trả `DT.token`. Phiên không hợp lệ hoặc mất quyền trả 401, vượt giới hạn trả 429, lỗi Redis hoặc DB trả 503.

| Method | Path | Quyền |
| --- | --- | --- |
| POST | `/auth/email-verification/challenges` | Công khai + reCAPTCHA + rate limit |
| POST | `/auth/email-verification/challenges/:challengeId/verify` | Công khai |
| POST | `/register`, `/login`, `/admin/login`, `/logout` | Công khai / đã đăng nhập |
| POST | `/renew` | Hồ sơ khách đang hoạt động trong shop |
| POST | `/admin/renew` | Quyền nội bộ trong shop |
| GET | `/profile` | Đã đăng nhập |
| GET | `/user/:id` | Chính chủ |
| PUT | `/user/update/:userId`, `/user/update-password/:userId` | Chính chủ |

## 5. Tiêu chí chấp nhận

- Given email đã tồn tại, when đăng ký, then 409 và không tạo account.
- Given OTP sai 5 lần, when nhập lần 6, then challenge bị khóa.
- Given khách A, when gọi `PUT /user/update/<id của B>`, then 403.
- Given tài khoản đã mua ở shop A, when đăng nhập lần đầu ở shop B bằng email, then vào được với giỏ trống và không có số điện thoại từ shop A.
- Given chủ shop A, when đăng nhập khu quản trị của shop B, then 401 như sai mật khẩu.
- Given nhân viên bị thu hồi vai trò, when thao tác tiếp trong khu quản trị, then 401 và về trang đăng nhập.
- Given token hết hạn, when gọi API nghiệp vụ hoặc mở kết nối Socket.IO, then 401 hoặc `UNAUTHORIZED`.
- Given token hết hạn còn trong cửa sổ gia hạn, when gọi đúng đường gia hạn với quyền còn hiệu lực, then 200 và `DT.token` mới.

## 6. Câu hỏi mở

- Thay `:userId` trên URL bằng endpoint `/me` để bỏ hẳn tham số dư thừa.
