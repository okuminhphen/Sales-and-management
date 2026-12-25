# Feature Specification: Giỏ hàng chịu được mất mạng và shop đóng cửa

**Feature Branch**: `feat/shop-cart`

**Created**: 2026-12-25

**Status**: Implemented

**Input**: [T01, T25](../../docs/platform/todo.md), theo [spec đặt hàng](../../docs/platform/specs/store-commerce.md) và [quyền theo shop](../../docs/platform/specs/store-access.md). Vòng đời đơn chốt ở [ADR-0006](../../docs/adr/0006-order-lifecycle.md).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Thêm hàng khi mạng chập chờn (Priority: P1)

Khách bấm thêm vào giỏ, mạng rớt trước khi có câu trả lời. Khách bấm lại và giỏ có đúng số lượng đã chọn, không gấp đôi và không bị kẹt.

**Why this priority**: Trước đây lần bấm thứ hai luôn bị từ chối với thông báo "chưa rõ kết quả", khách không thêm được món đó nữa trong phiên.

**Independent Test**: Cắt mạng sau khi máy chủ đã ghi, bấm lại, số lượng không đổi.

**Acceptance Scenarios**:

1. **Given** lệnh đã được ghi nhưng mất câu trả lời, **When** bấm lại, **Then** giỏ giữ đúng số lượng đã chọn.
2. **Given** lệnh chưa tới máy chủ, **When** bấm lại, **Then** hàng được thêm.
3. **Given** hai tab cùng đổi một dòng, **When** tab sau gửi số dựa trên giỏ cũ, **Then** lệnh bị từ chối, tab đó đọc lại giỏ.
4. **Given** giỏ khách vãng lai, **When** đăng nhập và gộp bị ngắt giữa chừng, **Then** lần đăng nhập sau gộp nốt phần còn lại, không cộng hai lần.

---

### User Story 2 - Giỏ của từng shop (Priority: P1)

**Acceptance Scenarios**:

1. **Given** hai tab mở shop A và B, **When** thêm hàng ở mỗi tab, **Then** hai giỏ tách nhau (O1).
2. **Given** SKU của shop B, **When** thêm vào giỏ shop A, **Then** bị từ chối như SKU không tồn tại, không lộ giá.

---

### User Story 3 - Xem đơn khi shop đã đóng (Priority: P2)

Shop ngừng bán hoặc bị tạm ngưng. Khách đã mua vẫn đăng nhập được và xem đơn cũ của mình.

**Acceptance Scenarios**:

1. **Given** shop từng có khách nay đã đóng, **When** mở địa chỉ shop, **Then** thấy shop đang tạm đóng và đường vào đơn đã đặt.
2. **Given** khách cũ, **When** đăng nhập, **Then** xem được đơn, trạng thái thanh toán và điểm nhận. Mọi thao tác mua bị chặn.
3. **Given** tài khoản chưa từng mua ở shop này, **When** đăng nhập, **Then** bị từ chối và không có hồ sơ mới.
4. **Given** bản nháp chưa từng mở bán, **When** mở địa chỉ, **Then** vẫn là không tìm thấy, không lộ tên shop.

### Edge Cases

- Số lượng vượt giới hạn hoặc bằng 0: từ chối trước khi hỏi cơ sở dữ liệu.
- Hàng ngừng bán: không thêm và không đổi số lượng được, vẫn xóa được.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Một lệnh giỏ hàng nêu SKU, số lượng muốn có và số lượng khách đang thấy. Lệnh chỉ ghi khi giỏ còn đúng số khách đang thấy.
- **FR-002**: Gửi lại một lệnh đã ghi trả kết quả cũ, giỏ không đổi.
- **FR-003**: Lệnh cộng dồn số lượng bị bỏ, vì gửi lại sẽ cộng hai lần.
- **FR-004**: Shop đóng nhưng từng có khách chỉ phục vụ đăng nhập, đăng xuất và đọc đơn của chính khách.
- **FR-005**: Đăng nhập vào shop đóng không tạo hồ sơ khách mới.

## Success Criteria *(mandatory)*

- **SC-001**: Mất câu trả lời ở bất kỳ lần gửi nào, bấm lại một lần cho giỏ đúng số lượng đã chọn.
- **SC-002**: Ở shop đóng, không đường ghi nào ngoài đăng nhập và đăng xuất hoạt động.

## Assumptions

- Khách không trả tiếp đơn đang chờ khi shop đã đóng. Đơn chưa trả tự hết hạn.
