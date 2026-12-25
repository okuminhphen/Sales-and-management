# Feature Specification: VNPay riêng của từng shop

**Feature Branch**: `feat/shop-vnpay`

**Created**: 2026-12-26

**Status**: Implemented

**Input**: [T31](../../docs/platform/todo.md), phần cấu hình. Theo [spec VNPay của nền tảng](../../docs/platform/specs/online-retail.md) BR-1…BR-3 và [ADR-0007](../../docs/adr/0007-shop-payment-secrets.md).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Tiền về đúng chủ (Priority: P1)

Khách của shop nào trả tiền thì tiền về tài khoản VNPay của shop đó.

**Why this priority**: Hiện mọi shop dùng chung khóa của HappyShop. Khách của shop khác chọn VNPay thì tiền vào tài khoản HappyShop.

**Independent Test**: Hai shop có hai mã kết nối. Mỗi địa chỉ thanh toán mang đúng mã của shop, IPN ký bằng khóa của shop kia bị từ chối.

**Acceptance Scenarios**:

1. **Given** shop chưa có cấu hình riêng, **When** khách đặt hàng, **Then** không có lựa chọn VNPay và API từ chối nếu vẫn gửi `vnpay`.
2. **Given** shop A và B đều có cấu hình, **When** khách của A trả tiền, **Then** địa chỉ thanh toán ký bằng khóa của A (O5).
3. **Given** một khoản của shop A, **When** IPN ký bằng khóa của B hoặc mang mã kết nối của B, **Then** bị từ chối và sổ không đổi.
4. **Given** hai shop nhận cùng một mã giao dịch của VNPay, **When** cả hai IPN tới, **Then** mỗi shop ghi đúng khoản của mình.

---

### User Story 2 - Chủ shop tự gắn tài khoản VNPay (Priority: P1)

Chủ shop nhập mã kết nối và khóa bí mật mà VNPay cấp, rồi bán qua VNPay được ngay.

**Independent Test**: Nhập khóa đúng thì trang đặt hàng có VNPay. Nhập khóa sai thì được báo và không có gì thay đổi.

**Acceptance Scenarios**:

1. **Given** mã và khóa đúng, **When** lưu, **Then** hệ thống hỏi thử VNPay, bật VNPay và không bao giờ hiện lại khóa.
2. **Given** VNPay không nhận mã hoặc khóa, **When** lưu, **Then** báo rõ, cấu hình đang dùng giữ nguyên.
3. **Given** không gọi được VNPay, **When** lưu, **Then** báo thử lại, không bật cấu hình chưa kiểm.
4. **Given** nhân viên hoặc người ngoài shop, **When** đọc hoặc lưu, **Then** bị từ chối.

---

### User Story 3 - Đổi khóa, ngừng nhận (Priority: P2)

**Acceptance Scenarios**:

1. **Given** khách đang trả một khoản, **When** chủ shop đổi khóa, **Then** IPN của khoản đó vẫn được kiểm bằng khóa cũ và ghi nhận đúng.
2. **Given** chủ shop ngừng VNPay, **When** khách mới đặt hàng, **Then** không còn lựa chọn VNPay. Khoản đang trả vẫn được ghi nhận.

### Edge Cases

- HappyShop chưa có cấu hình riêng: dùng khóa trong biến môi trường như trước. Có rồi thì dùng cấu hình riêng.
- Khoản cũ tạo trước thay đổi này, của bất kỳ shop nào: vẫn kiểm bằng khóa trong biến môi trường, vì đã ký bằng khóa đó.
- Máy chủ chưa đặt khóa mã hóa: màn hình báo chưa dùng được, không lưu khóa ở dạng đọc được.
- Mất khóa mã hóa: không ký và không kiểm được. IPN trả lỗi để VNPay gửi lại, không ghi sai.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Mỗi khoản VNPay ghi lại phiên bản cấu hình đã ký nó.
- **FR-002**: Khóa bí mật được mã hóa trong cơ sở dữ liệu, gắn với shop và mã kết nối. Không có trong phản hồi, log hay nhật ký thao tác.
- **FR-003**: Chỉ bật cấu hình mà VNPay vừa xác nhận.
- **FR-004**: Mỗi shop có nhiều nhất một cấu hình đang dùng. Cấu hình cũ được giữ để kiểm khoản cũ.
- **FR-005**: Chỉ chủ shop, hoặc quản trị nền tảng, đọc và đổi được cấu hình.
- **FR-006**: Lựa chọn VNPay ở trang đặt hàng phụ thuộc shop đang mở.

## Success Criteria *(mandatory)*

- **SC-001**: Không có đường nào để khách của một shop trả vào tài khoản của shop khác.
- **SC-002**: Đổi khóa không làm mất khoản nào.
- **SC-003**: Shop mới bật VNPay mà không cần sửa máy chủ.

## Assumptions

- Nền tảng không giữ tiền. Mỗi shop tự ký hợp đồng với VNPay.
- Hoàn tiền, đơn có sự cố và đối soát khoản chưa rõ nằm ở spec 030.
- VNPay không ghi rõ API truy vấn kiểm chữ ký trước hay sau khi tìm giao dịch. Nếu tìm trước, bước xác nhận chỉ chứng minh mã kết nối đúng. Cần kiểm lại bằng tài khoản thật.
- Chưa có tài khoản VNPay thật để thử. Phần gọi VNPay được thử với máy chủ giả theo [tài liệu của VNPay](https://sandbox.vnpayment.vn/apis/docs/truy-van-hoan-tien/querydr&refund.html).
