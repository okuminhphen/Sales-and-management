# Dữ liệu cá nhân

Cập nhật: 2026-12-25. Bảng dưới lấy từ [schema revision 11](../database-v2/target-schema.dbml) và code hiện tại.
Đây là kiểm kê kỹ thuật, không phải tư vấn pháp lý. Cần người có chuyên môn xác nhận nghĩa vụ trước khi mở bán.

## Đang lưu gì

| Dữ liệu | Bảng | Dùng để |
| --- | --- | --- |
| Email, hash mật khẩu | `accounts` | Đăng nhập. Một tài khoản dùng chung cho nhiều shop |
| Họ tên, số điện thoại của khách | `customers`, `customer_addresses` | Hồ sơ riêng của từng shop |
| Tên, email, số điện thoại trên đơn | `orders`, `shipments` | Bản chụp lúc đặt. Không đổi khi khách sửa hồ sơ |
| Họ tên, email, số điện thoại nhân viên | `employees` | Vận hành chi nhánh |
| Nội dung trò chuyện | `messages` | Hỗ trợ khách |
| Hành vi xem và mua | `customer_product_stats` | Gợi ý sản phẩm |
| Email đang xác minh, mã OTP dạng HMAC | Redis | Tự hết hạn: OTP 5 phút, token xác minh 10 phút |

Sự kiện đơn hàng trong `outbox_events` chỉ chứa ID, không chứa tên hoặc số điện thoại.

## Gửi ra ngoài

| Nhà cung cấp | Nhận gì | Khi nào |
| --- | --- | --- |
| Resend | Email và nội dung thư | Gửi OTP, thư chào mừng |
| Google Gemini | Câu hỏi chat, tối đa 6 lượt gần nhất, dữ liệu sản phẩm | Khi có `GEMINI_API_KEY` |
| Google reCAPTCHA | Token trình duyệt và địa chỉ IP | Khi bật reCAPTCHA |
| VNPay | Mã giao dịch, số tiền, địa chỉ IP | Khi khách thanh toán VNPay |
| Cloudinary | Ảnh tải lên | Khi quản trị viên thêm ảnh |
| GHN | Tên, số điện thoại, địa chỉ nhận | Có code nhưng chưa có luồng nào gọi |

## Quy tắc khi viết code

- Thêm cột chứa dữ liệu cá nhân thì cập nhật bảng trên trong cùng PR.
- Không ghi body request, email, số điện thoại, OTP hoặc token vào log. Dùng `X-Request-ID` để tra.
- Payload sự kiện chỉ mang ID. Bên nhận tự đọc dữ liệu theo quyền của nó.
- Dữ liệu test là dữ liệu bịa, email dùng tên miền `.test`.
- Trang quản trị và API chỉ trả trường màn hình cần.

## Chưa có

| Thiếu | Hệ quả |
| --- | --- |
| Thời hạn lưu và job xóa | Đơn, tin nhắn và hành vi được giữ mãi |
| Xuất hoặc xóa dữ liệu theo yêu cầu của khách | Phải làm tay trên database |
| Ẩn danh đơn cũ | Tên và số điện thoại nằm trong đơn vĩnh viễn |
| Thông báo quyền riêng tư và ghi nhận đồng ý | Khách chưa biết câu hỏi chat được gửi tới Gemini |
| Mã hóa riêng cho cột nhạy cảm | Dựa vào mã hóa ổ đĩa và quyền truy cập database |

Cả năm mục cần được quyết định trước khi lưu dữ liệu khách thật.
