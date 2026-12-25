# Feature Specification: Báo giá và đặt hàng

**Feature Branch**: `feat/quote-checkout`

**Created**: 2026-12-25

**Status**: Implemented

**Input**: [T26, T27](../../docs/platform/todo.md), theo [spec đặt hàng](../../docs/platform/specs/store-commerce.md) BR-2, BR-3 và [ADR-0006](../../docs/adr/0006-order-lifecycle.md).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Thấy đúng số tiền trước khi đặt (Priority: P1)

Khách mở trang đặt hàng, thấy giá, giảm giá và tổng tiền do máy chủ tính. Số tiền trên đơn luôn bằng số khách đã thấy.

**Why this priority**: Trước đây trang chỉ cộng giá trong giỏ. Giá đổi hoặc mã giảm giá sai thì khách chỉ biết sau khi bấm.

**Independent Test**: Đổi giá giữa lúc xem và lúc đặt. Đơn không được tạo, khách thấy giá mới và phải bấm lại.

**Acceptance Scenarios**:

1. **Given** giỏ có nhiều loại hàng, **When** mở trang đặt hàng, **Then** mỗi dòng có giá của đúng SKU và tổng tiền sau giảm giá.
2. **Given** giá SKU đổi sau khi xem, **When** bấm đặt, **Then** không tạo đơn, trang báo giá mới (O2).
3. **Given** mã giảm giá không dùng được, **When** áp mã, **Then** nói rõ lý do và cho bỏ mã, các thông tin khác giữ nguyên.
4. **Given** báo giá đã quá 15 phút, **When** bấm đặt, **Then** không tạo đơn, trang lấy báo giá mới.

---

### User Story 2 - Chọn điểm nhận còn hàng (Priority: P1)

**Acceptance Scenarios**:

1. **Given** chi nhánh A đủ hàng, B thiếu, **When** mở danh sách điểm nhận, **Then** thấy B không đủ hàng trước khi chọn.
2. **Given** hàng vừa hết ở nơi đang chọn, **When** bấm đặt, **Then** không tạo đơn, trang nêu món thiếu và gợi ý điểm nhận còn đủ.
3. **Given** không điểm nhận nào đủ cả giỏ, **When** xem, **Then** trang đề nghị bớt món hoặc đặt làm nhiều lần. Hệ thống không tự chia đơn (O6).
4. **Given** kho tổng hoặc chi nhánh không nhận khách, **When** gửi mã nơi đó, **Then** bị từ chối (O5).

---

### User Story 3 - Trả tiền khi đến lấy (Priority: P1)

Shop chưa có VNPay vẫn nhận được đơn. Khách chọn trả tiền mặt khi đến lấy.

**Acceptance Scenarios**:

1. **Given** shop không có VNPay, **When** đặt hàng, **Then** tạo được đơn trả khi đến lấy, hàng được giữ 2 giờ chờ shop xác nhận.
2. **Given** tổng tiền bằng 0, **When** đặt, **Then** không hỏi cách trả tiền và không có khoản thu nào.
3. **Given** đơn trả khi đến lấy, **When** gọi đường tạo thanh toán VNPay, **Then** bị từ chối.
4. **Given** khách đã có ba đơn trả khi đến lấy chờ xác nhận ở shop, **When** đặt thêm, **Then** bị từ chối, để một người không giữ hết hàng.

---

### User Story 4 - Mất mạng lúc đặt (Priority: P1)

**Acceptance Scenarios**:

1. **Given** đơn đã tạo nhưng mất câu trả lời, **When** bấm lại, **Then** nhận đúng đơn cũ, kể cả khi báo giá đã hết hạn hoặc shop vừa đóng.
2. **Given** cùng mã lần đặt nhưng khác nội dung, **When** gửi, **Then** bị từ chối.

### Edge Cases

- SKU, chi nhánh hoặc mã giảm giá của shop khác: như không tồn tại, không lộ giá.
- Báo giá của khách khác hoặc shop khác: không dùng được.
- Hai khách cùng đặt món cuối: một người thành công, người kia được báo hết hàng.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Báo giá trả giá từng dòng, giảm giá, tổng tiền, các cách trả tiền dùng được và tình trạng đủ hàng ở từng điểm nhận. Báo giá không giữ hàng.
- **FR-002**: Lệnh đặt phải kèm báo giá còn hạn. Máy chủ tính lại trong giao dịch tạo đơn và chỉ tạo khi mọi số tiền còn đúng như báo giá.
- **FR-003**: Đơn ghi cách trả tiền lúc đặt và không đổi được. Đơn cũ không có cách trả thì để trống.
- **FR-004**: Tình trạng hàng chỉ nói đủ hay thiếu, không lộ số tồn.
- **FR-005**: Shop đã đóng không nhận đơn mới, kể cả khi gọi qua địa chỉ quản trị.
- **FR-006**: Đường đặt hàng cũ bị bỏ, để không còn cách tạo đơn mà không qua báo giá.

## Success Criteria *(mandatory)*

- **SC-001**: Không có đơn nào khác số tiền khách đã thấy, kiểm bằng test đổi giá giữa hai bước.
- **SC-002**: Shop mới có hàng và điểm nhận tạo được đơn mà không cần cấu hình thanh toán.
- **SC-003**: Gửi lại một lần đặt luôn cho đúng một đơn.

## Assumptions

- Khách phải đăng nhập trước khi đặt, như hiện nay.
- VNPay vẫn dùng một tài khoản của nền tảng cho tới T31.
- Xác nhận và bàn giao đơn trả tiền mặt nằm ở T28 và T29. Trước đó đơn này chỉ hủy được.
