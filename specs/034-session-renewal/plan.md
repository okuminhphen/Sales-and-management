# Kế hoạch gia hạn phiên

Theo [đặc tả](spec.md).

| Thành phần | Cách làm | Kiểm chứng |
| --- | --- | --- |
| API | Giữ bộ kiểm JWT truy cập. Thêm bộ kiểm riêng cho gia hạn và kết thúc phiên. Đọc lại quyền theo shop và dấu mật khẩu. | PostgreSQL riêng, đồng hồ giả, kiểm cả đường thường và cổng quản trị |
| Redis | Giới hạn theo `sid`, lưu dấu thu hồi đến mốc 12 giờ. | Giả lập giới hạn, lỗi đọc và ghi |
| Web | Chốt phiên đồng bộ, đợi một lời gọi chung, thay token theo `sid` trước khi gửi lại. | Hai yêu cầu đồng thời, đổi phiên, giỏ và thanh toán |
| Chat | Báo hết hạn trước khi ngắt. Đọc lại token lúc bắt tay. | Ngắt kết nối, tab bỏ quên và lỗi gia hạn |

Triển khai API trước web. Khi quay lại phiên bản cũ, JWT vẫn chịu giới hạn truy cập 15 phút. Người dùng có thể phải đăng nhập lại.
