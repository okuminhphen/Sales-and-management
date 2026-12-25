# Feature Specification: Xác nhận, bàn giao và tự hủy đơn

**Feature Branch**: `feat/pickup-handover`

**Created**: 2026-12-25

**Status**: Implemented

**Input**: [T28, T29, T30](../../docs/platform/todo.md), theo [spec đặt hàng](../../docs/platform/specs/store-commerce.md) BR-4…BR-7 và [ADR-0006](../../docs/adr/0006-order-lifecycle.md).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Nhận đơn và báo sẵn sàng (Priority: P1)

Nhân viên xem đơn mới, xác nhận còn hàng, chuẩn bị rồi báo khách đến lấy.

**Why this priority**: Từ spec 027 shop đã nhận được đơn trả tiền mặt nhưng chưa xác nhận được.

**Independent Test**: Đặt một đơn trả tiền mặt, xác nhận rồi báo sẵn sàng. Hàng vẫn được giữ sau 2 giờ và đơn có hạn lấy 48 giờ.

**Acceptance Scenarios**:

1. **Given** đơn trả tiền mặt còn hạn giữ hàng, **When** xác nhận, **Then** đơn chuyển sang đang chuẩn bị, hàng được giữ không hạn, có hạn lấy là 48 giờ sau.
2. **Given** đơn VNPay chưa trả đủ hoặc có giao dịch chưa rõ, **When** xác nhận, **Then** bị từ chối.
3. **Given** đơn cũ chưa ghi cách trả tiền, **When** xác nhận mà chưa trả đủ, **Then** bị từ chối.
4. **Given** đơn cũ đã xác nhận từ trước, **When** báo sẵn sàng, **Then** được nếu đã trả đủ và hàng còn giữ.

---

### User Story 2 - Thu tiền và bàn giao (Priority: P1)

Khách đến quầy. Nhân viên đếm tiền, giao hàng và bấm một nút.

**Independent Test**: Bấm bàn giao hai lần cùng lúc. Chỉ có một khoản thu và kho trừ một lần.

**Acceptance Scenarios**:

1. **Given** đơn tiền mặt đã sẵn sàng, **When** xác nhận đã nhận đúng tổng tiền, **Then** một lần ghi gồm: khoản thu có tên người thu, trừ kho từng món, voucher đã dùng, đơn hoàn tất (O3).
2. **Given** số tiền nhập khác tổng đơn, **When** bàn giao, **Then** bị từ chối và không có gì thay đổi.
3. **Given** bấm hai lần hoặc hai người cùng bấm, **When** bàn giao, **Then** đơn chỉ hoàn tất một lần (O3).
4. **Given** đơn 0đ, **When** bàn giao, **Then** trừ kho một lần và không có khoản thu (O5).
5. **Given** lỗi ở giữa giao dịch, **When** bàn giao, **Then** không còn dữ liệu nửa chừng.

---

### User Story 3 - Hủy và tự hủy (Priority: P1)

**Acceptance Scenarios**:

1. **Given** đơn chưa bàn giao và không giữ tiền của khách, **When** nhân viên hủy có lý do, **Then** hàng và voucher được trả ngay, kể cả khi đơn đã xác nhận.
2. **Given** đơn đã thu tiền hoặc có giao dịch chưa rõ, **When** hủy, **Then** bị từ chối.
3. **Given** hết hạn giữ hàng mà chưa xác nhận và chưa trả tiền, **When** worker chạy, **Then** cả đơn bị hủy, hàng và voucher được trả (O4).
4. **Given** xác nhận và tự hủy xảy ra cùng lúc, **When** cả hai chạy, **Then** chỉ một bên thắng, không có đơn đã xác nhận mà mất hàng (O4).
5. **Given** đơn quá hạn lấy 48 giờ, **When** worker chạy, **Then** đơn giữ nguyên để nhân viên gọi khách.

### Edge Cases

- Đơn của shop khác: như không tồn tại. Đơn của chi nhánh khác: 403.
- Đơn giao hàng hoặc đơn bán tại quầy cũ: không đi qua các bước này.
- Đơn 0đ cũ chưa ghi cách trả tiền: không tự hủy, như trước.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Đơn nhận tại cửa hàng có bốn lệnh: xác nhận, sẵn sàng, bàn giao, hủy. Lệnh nào cũng chạy lại được mà không làm hai lần.
- **FR-002**: Lệnh sai bước bị từ chối với một mã rõ ràng, để người dùng tải lại.
- **FR-003**: Khoản thu tiền mặt chỉ được ghi khi bàn giao, kèm người thu và thời điểm.
- **FR-004**: Voucher của đơn tiền mặt và đơn 0đ chỉ tính là đã dùng khi bàn giao.
- **FR-005**: Đơn quá hạn mà chưa xác nhận, chưa trả tiền bị hủy nguyên đơn, có ghi lịch sử.
- **FR-006**: Mọi lần đổi trạng thái ghi lịch sử và một sự kiện, cùng giao dịch.
- **FR-007**: Khu quản trị có đủ bốn lệnh. Trước khi bàn giao đơn tiền mặt phải hiện rõ số tiền cần thu.

## Success Criteria *(mandatory)*

- **SC-001**: Sau mọi kịch bản, tổng khoản thu, số hàng trừ kho và trạng thái đơn khớp nhau.
- **SC-002**: Shop không có VNPay bán trọn một đơn, từ lúc khách đặt đến lúc hoàn tất.
- **SC-003**: Không có đơn nào giữ hàng mãi vì khách bỏ dở.

## Assumptions

- Hoàn tiền và đơn đã trả mà không giao được nằm ở T31.
- Danh sách đơn cần gọi lại và báo cáo doanh số nằm ở T32, T33.
- Worker `inventory-reservation:expire` phải chạy đều. Worker dừng thì hàng bị giữ lâu hơn, không bán sai.
