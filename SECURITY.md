# Chính sách bảo mật

## Phiên bản được hỗ trợ

Dự án chưa có bản phát hành. Bản vá bảo mật vào nhánh `develop` trước, rồi vào `main`.

## Báo lỗ hổng

Repository này công khai. **Không mô tả lỗ hổng, mã khai thác hoặc dữ liệu thật trong issue, PR hay discussion.**

1. Mở tab **Security** của repository và chọn **Report a vulnerability**.
2. Nếu không thấy nút đó, mở issue tiêu đề "Cần kênh báo lỗi bảo mật". Không ghi chi tiết. Chủ repository sẽ mở kênh riêng.

Báo cáo nên có phần bị ảnh hưởng, các bước tái hiện trên môi trường của bạn, hậu quả và commit đã thử.

## Phạm vi

- Cần báo: xem hoặc sửa dữ liệu của shop, chi nhánh hay khách khác, vượt quyền, giả mạo thanh toán, lộ secret hoặc dữ liệu cá nhân, chạy mã từ xa.
- Chỉ thử trên máy của bạn với dữ liệu giả. Không thử trên hệ thống hoặc tài khoản của người khác, không tấn công từ chối dịch vụ.

## Lộ secret

Nếu secret đã vào Git, thu hồi và tạo secret mới ở nhà cung cấp trước. Xóa khỏi lịch sử Git không làm secret đó an toàn trở lại.

Kiểm soát hiện có, rủi ro còn mở và checklist release nằm ở [tài liệu bảo mật](docs/quality/security.md).
Dữ liệu cá nhân nằm ở [dữ liệu cá nhân](docs/quality/data-privacy.md).
