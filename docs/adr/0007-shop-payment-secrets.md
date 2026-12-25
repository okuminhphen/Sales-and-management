# ADR-0007 — Khóa thanh toán của từng shop

## Trạng thái

Accepted — 2026-12-26. Chủ dự án giao quyền chọn phương án ngày 2026-12-25.

## Bối cảnh

Mỗi shop có hợp đồng VNPay riêng, gồm mã kết nối và khóa bí mật. Ai có khóa thì giả được thông báo đã nhận tiền của shop đó.
Nền tảng phải ký và kiểm bằng khóa này trong từng yêu cầu, nên không thể chỉ lưu dạng băm.

## Quyết định

1. **Lưu khóa trong cơ sở dữ liệu ở dạng mã hóa** AES-256-GCM. Khóa mã hóa nằm ở biến môi trường `PAYMENT_CONFIG_KEY`, không ở cơ sở dữ liệu.
2. **Bản mã gắn với shop và mã kết nối.** Chép dòng sang shop khác thì không giải mã được.
3. **Đổi cấu hình là thêm dòng mới.** Dòng cũ được giữ để kiểm khoản đã ký bằng nó.
4. **Chỉ bật khi VNPay đã xác nhận.**
5. **Đổi được khóa mã hóa.** `PAYMENT_CONFIG_KEY` nhận nhiều khóa cách nhau bằng dấu phẩy. Khóa đầu dùng để mã hóa, các khóa sau chỉ để đọc.

## Phương án đã cân nhắc

| Phương án | Lợi ích | Lý do chưa chọn |
| --- | --- | --- |
| Khóa của mọi shop trong biến môi trường, cơ sở dữ liệu giữ tham chiếu | Không có khóa nào trong bản sao lưu | Mỗi shop mới phải sửa và khởi động lại máy chủ |
| Kho bí mật riêng như Vault | Kiểm soát và ghi vết tốt nhất | Thêm một hệ thống phải vận hành. Có thể chuyển sau, vì mọi chỗ đọc khóa đi qua một cổng |
| Nền tảng thu hộ rồi chuyển cho shop | Shop không cần hợp đồng riêng | Cần giấy phép trung gian thanh toán |

## Hệ quả

- Chủ shop tự bật VNPay, không cần người vận hành.
- Lộ bản sao lưu cơ sở dữ liệu không làm lộ khóa. Lộ cả `PAYMENT_CONFIG_KEY` thì mọi shop phải đổi khóa với VNPay.
- Mất `PAYMENT_CONFIG_KEY` thì mọi shop phải nhập lại, và khoản đang chờ phải đối soát tay. Phải sao lưu khóa này tách khỏi cơ sở dữ liệu.
