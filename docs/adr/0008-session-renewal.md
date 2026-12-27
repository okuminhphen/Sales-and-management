# ADR-0008 — Gia hạn phiên theo hoạt động trong từng tab

## Trạng thái

Accepted — 2026-12-27. Chủ dự án đã chốt thời hạn cho khách và khu quản trị.

## Bối cảnh

Mỗi JWT sống 15 phút. Khi khách đang thanh toán hoặc nhân viên đang xử lý đơn, lần gọi tiếp theo có thể trả 401. Một tab có thể giữ nhiều lần đăng nhập. Một lần đăng nhập từ danh sách cửa hàng cũng có thể mở nhiều khu quản trị. Xem [hợp đồng trình duyệt](../../specs/013-store-switcher/contracts/browser-session.md).

## Quyết định

Mỗi lần kiểm tra mật khẩu thành công tạo một `sid` ngẫu nhiên và một `startedAt` cố định. Token chứa dấu HMAC-SHA256 rút gọn còn 128 bit, dùng `JWT_SECRET` với nhãn riêng và đúng chuỗi băm đã kiểm tra. JWT mới hết hạn ở mốc sớm hơn giữa 15 phút sau khi cấp và 12 giờ sau đăng nhập.

Chỉ đường gia hạn và đăng xuất chấp nhận JWT quá hạn còn trong cửa sổ gia hạn. Chúng vẫn kiểm chữ ký HS256, issuer, audience và claims. Đến 2 giờ sau lần cấp gần nhất hoặc 12 giờ sau đăng nhập thì phải nhập lại mật khẩu. Gia hạn đọc lại tài khoản, hồ sơ hoặc quyền trong shop, dấu mật khẩu và trạng thái thu hồi trong Redis. Giới hạn 10 lần mỗi phút theo `sid`. Lỗi phụ thuộc khi gia hạn trả 503.

Web chỉ chủ động gia hạn khi sắp gửi yêu cầu, từ phút thứ 10 tính theo thời điểm nhận token. Các yêu cầu cùng phiên dùng chung một lần gia hạn. Sau 401, web thử lại yêu cầu một lần. Chat chỉ tự gia hạn nếu có thao tác trong 2 giờ qua. Không có bộ hẹn giờ gia hạn định kỳ.

## Phương án đã cân nhắc

- Cookie gia hạn được chia sẻ giữa các tab của cùng trình duyệt. Cookie có thể chọn nhầm tài khoản khi hai tab mở cùng shop bằng hai lần đăng nhập khác nhau.
- Bảng phiên cho phép liệt kê và thu hồi từng thiết bị, nhưng cần migration và quản lý vòng đời bản ghi. Yêu cầu hiện tại chỉ cần nhớ các lần đăng xuất cho tới khi hết 12 giờ. Redis đã phục vụ giới hạn tần suất.
- Chỉ kéo dài hạn JWT sẽ kéo dài cả thời gian sử dụng token đã bị lộ mà không kiểm tra lại mật khẩu.

## Hệ quả

- XSS trong tab có thể lấy token và liên tục gia hạn tới mốc 12 giờ, trừ khi người dùng đăng xuất thành công ở Redis hoặc đổi mật khẩu. JWT đã cấp vẫn có thể dùng tối đa 15 phút trong phạm vi quyền còn hiệu lực. Đổi mật khẩu cấp lại token cho phiên hiện tại, giữ nguyên mốc 12 giờ.
- Đăng xuất vẫn trả 200 khi Redis lỗi. API ghi lỗi phụ thuộc. Nếu Redis mất dấu thu hồi, token cũ có thể gia hạn trong thời gian còn lại. Khi cần vô hiệu hóa mọi lần gia hạn, người dùng có thể đổi mật khẩu.
- Token cũ thiếu thông tin phiên dùng được đến khi hết hạn. Khi triển khai, người giữ token cũ cần đăng nhập lại một lần. Không cần cấu hình hoặc bảng mới.

Xem [đặc tả 034](../../specs/034-session-renewal/spec.md) và [runbook](../operations/runbook.md#sự-cố-thường-gặp).
