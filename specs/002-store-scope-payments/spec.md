# Feature Specification: Thanh toán, trả hàng và giao hàng tách theo từng shop

**Feature Branch**: `feat/store-scope-payments`

**Created**: 2026-12-22

**Status**: Implemented

**Input**: Làm T07d sau khi T07c đã vào `develop`. Thanh toán VNPay, trạng thái thanh toán, nhập lại hàng trả và phiếu giao hàng
chỉ đọc và ghi trong một shop. Mục [T07d](../../docs/platform/todo.md) của kế hoạch nhiều shop.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Tiền về đúng đơn của đúng shop (Priority: P1)

Lan trả tiền cho một đơn ở shop Mây và một đơn ở shop Nếp. VNPay báo kết quả về một địa chỉ chung và không nói tên shop.
Hệ thống vẫn ghi mỗi khoản vào đúng đơn và đúng shop.

**Why this priority**: Ghi nhầm tiền giữa hai chủ shop là lỗi nặng nhất của phần này.

**Independent Test**: Hai shop mở thanh toán cùng khóa, nhận kết quả rồi so sổ từng bên.

**Acceptance Scenarios**:

1. **Given** mỗi shop có một đơn chờ trả, **When** Lan mở thanh toán ở cả hai với cùng khóa yêu cầu, **Then** mỗi shop có một khoản chờ của riêng mình. Gửi lại trả về đúng khoản cũ.
2. **Given** hai khoản đang chờ, **When** VNPay báo thành công cho từng khoản, **Then** khoản, sự kiện và trạng thái đơn đều nằm ở shop của đơn đó.
3. **Given** cùng một mã sự kiện và mã giao dịch xuất hiện ở hai shop, **When** xử lý cả hai, **Then** shop này không làm shop kia bị báo trùng.
4. **Given** một kết quả đã xử lý, **When** VNPay gửi lại, **Then** không ghi thêm gì.

---

### User Story 2 - Không xem hoặc mở thanh toán của shop khác (Priority: P1)

Chủ shop Mây biết mã đơn của Nếp vẫn không xem được đã trả bao nhiêu và không mở được khoản mới cho đơn đó.

**Why this priority**: Số tiền và trạng thái trả là thông tin kinh doanh của shop khác.

**Independent Test**: Dùng quyền của Mây thử đọc và mở thanh toán trên đơn của Nếp.

**Acceptance Scenarios**:

1. **Given** đơn của Nếp đã có khoản trả và khoản hoàn, **When** Mây hỏi trạng thái, **Then** kết quả như đơn không tồn tại.
2. **Given** đơn chờ trả của Nếp, **When** mở thanh toán trong phạm vi Mây, **Then** bị từ chối và không có thay đổi nào.

---

### User Story 3 - Hàng trả về kho của đúng shop (Priority: P2)

Hàng trả đã kiểm được nhập lại điểm nhận của shop đã bán, kể cả khi điểm đó chưa từng có mặt hàng này.

**Why this priority**: Đã có logic nhưng chưa có màn hình nào gọi. Phải tách trước khi mở API trả hàng.

**Independent Test**: Hai shop nhập lại hàng trả với cùng khóa thao tác.

**Acceptance Scenarios**:

1. **Given** mỗi shop có một phiếu trả đã kiểm, **When** cả hai nhập lại với cùng khóa, **Then** tồn và biến động tăng riêng ở từng shop.
2. **Given** dòng trả của Nếp, **When** nhập lại trong phạm vi Mây, **Then** bị từ chối như chưa sẵn sàng và không có thay đổi nào.

---

### User Story 4 - Phiếu giao của đúng shop (Priority: P2)

Phiếu giao chờ gửi hãng vận chuyển chỉ tạo được cho đơn của shop mình.

**Why this priority**: Giống phần trả hàng, logic đã có nhưng chưa mở cho người dùng.

**Independent Test**: Tạo phiếu ở cả hai shop rồi thử tạo chéo.

**Acceptance Scenarios**:

1. **Given** mỗi shop có một đơn giao, **When** tạo phiếu, **Then** phiếu nằm ở đúng shop. Gửi lại trả về phiếu cũ.
2. **Given** đơn giao của Nếp, **When** tạo phiếu trong phạm vi Mây, **Then** kết quả như đơn không tồn tại.
3. **Given** mã yêu cầu gửi hãng đã dùng ở Mây, **When** Nếp dùng lại mã đó, **Then** bị báo trùng, vì hãng nhìn thấy mã này trên toàn hệ thống.

### Edge Cases

- Kết quả của VNPay cho mã khoản không tồn tại. Trả lời như hiện nay và không ghi gì.
- Shop tạm ngưng trong lúc khách đang trả. Tiền đã thu vẫn phải được ghi nhận.
- Trình duyệt quay về từ VNPay không nêu shop. Chỉ dùng kết quả đã xác thực chữ ký để tìm mã đơn, không ghi gì.
- Quản trị viên của `happyshop` hỏi trạng thái đơn của shop khác. Kết quả như đơn không tồn tại.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Mở thanh toán PHẢI chỉ áp dụng cho đơn của shop đang mua và ghi khoản mới vào shop đó.
- **FR-002**: Kết quả từ VNPay PHẢI được ghi vào shop của khoản thanh toán. Hệ thống KHÔNG nhận tên shop từ nội dung gửi về.
- **FR-003**: Kiểm trùng sự kiện và mã giao dịch PHẢI tính riêng từng shop.
- **FR-004**: Trạng thái thanh toán và hoàn tiền PHẢI chỉ gồm dữ liệu của shop được hỏi.
- **FR-005**: Nhập lại hàng trả PHẢI chỉ tác động tồn của shop sở hữu phiếu trả. Khóa thao tác độc lập giữa các shop.
- **FR-006**: Tạo phiếu giao PHẢI chỉ áp dụng cho đơn của shop. Mã yêu cầu gửi hãng vẫn duy nhất toàn hệ thống.
- **FR-007**: Khoản trả, sự kiện, tồn, biến động và phiếu giao mới PHẢI ghi rõ shop.
- **FR-008**: Địa chỉ web và định dạng trả lời hiện có PHẢI giữ nguyên.

### Key Entities

- **Khoản thanh toán**: một lần trả cho một đơn, thuộc shop của đơn.
- **Sự kiện thanh toán**: kết quả đã xác thực từ nhà cung cấp, gắn với một khoản.
- **Khoản hoàn**: tiền trả lại từ một khoản. Hiện chỉ được đọc, chưa có luồng tạo.
- **Phiếu trả và dòng trả**: hàng khách trả cho một đơn.
- **Phiếu giao**: thông tin gửi hãng vận chuyển cho một đơn.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% lệnh trên khi nhận mã của shop khác để lại 0 thay đổi ở cả hai shop.
- **SC-002**: Hai shop dùng cùng khóa, cùng mã sự kiện và mã giao dịch đều hoàn tất thanh toán và nhập lại hàng.
- **SC-003**: 100% bài kiểm tra đang có tiếp tục đạt.
- **SC-004**: Bỏ thử từng điều kiện lọc và từng chỗ ghi shop, mỗi chỗ đều bị phát hiện hoặc có lý do trong [research](research.md).

## Assumptions

- Dữ liệu và khóa ngoại theo shop đã có từ migration 0008. Không đổi schema.
- Mọi shop còn dùng chung một tài khoản VNPay. Tài khoản riêng từng shop thuộc T31.
- Chưa mở API trả hàng, hoàn tiền hay giao hàng. Các luồng đó thuộc kế hoạch sau.
- Phương thức thanh toán là danh mục chung của nền tảng, không thuộc shop.
- Trang kết quả thanh toán theo tên shop thuộc T09.
