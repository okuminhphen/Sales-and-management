# Feature Specification: Danh sách cần xử lý và báo cáo bán hàng

**Feature Branch**: `feat/orders-reports`

**Created**: 2026-12-26

**Status**: Implemented

**Input**: [T32 và T33](../../docs/platform/todo.md). Theo [spec đặt hàng](../../docs/platform/specs/store-commerce.md) phần báo cáo và bài nghiệm thu O3.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Mở màn đơn hàng là thấy việc phải làm (Priority: P1)

Nhân viên mở mục Đơn hàng. Danh sách đầu tiên chỉ gồm đơn đang chờ một người xử lý, kèm việc cần làm.

**Why this priority**: Hiện danh sách trộn đơn đã xong với đơn đang chờ. Đơn quá hạn lấy hoặc tiền chưa hoàn không nổi lên.

**Independent Test**: Tạo mỗi loại một đơn. Danh sách cần xử lý có đúng các đơn đó, mỗi đơn một lý do, và số đếm khớp.

**Acceptance Scenarios**:

1. **Given** đơn trả tiền khi nhận chưa xác nhận, **When** mở danh sách, **Then** đơn nằm ở nhóm "Chờ xác nhận".
2. **Given** đơn VNPay khách chưa trả, **When** mở danh sách, **Then** đơn không xuất hiện, vì shop chưa có gì để làm.
3. **Given** đơn đã xác nhận quá hạn đến lấy, **When** mở danh sách, **Then** đơn nằm ở nhóm "Quá hạn lấy".
4. **Given** tiền tới sau khi đơn đã hủy, hoặc có khoản hoàn chưa chuyển, **When** mở danh sách, **Then** đơn nằm ở nhóm "Chờ hoàn tiền".
5. **Given** nhân viên của một chi nhánh, **When** mở danh sách hoặc yêu cầu chi nhánh khác, **Then** chỉ thấy đơn của chi nhánh mình.

---

### User Story 2 - Doanh số khớp với đơn đã giao (Priority: P1)

Chủ shop chọn khoảng ngày và chi nhánh, thấy doanh số, số đơn và tiền hoàn theo từng ngày hoặc tháng.

**Why this priority**: Trang tổng quan đang tính theo ngày đặt. Đơn đặt tháng trước, giao tháng này bị ghi nhầm tháng.

**Independent Test**: Đơn giao lúc 23:59 và 00:00 giờ Việt Nam nằm ở hai ngày khác nhau. Bàn giao gửi hai lần chỉ có một đơn trong báo cáo.

**Acceptance Scenarios**:

1. **Given** một đơn đặt ngày 1 và giao ngày 3, **When** xem báo cáo, **Then** doanh số nằm ở ngày 3.
2. **Given** một khoản đã hoàn, **When** xem báo cáo, **Then** số tiền nằm ở cột tiền hoàn của ngày hoàn và không trừ vào doanh số.
3. **Given** quản lý chi nhánh, **When** xem báo cáo, **Then** chỉ thấy chi nhánh mình. Nhân viên bán hàng và nhân viên kho không xem được.

---

### User Story 3 - Mã đơn đọc được qua điện thoại (Priority: P2)

1. **Given** khách đặt đơn mới, **When** đơn được tạo, **Then** mã có 8 ký tự, không có ký tự dễ nhầm và không cho biết shop có bao nhiêu đơn.

### Edge Cases

- Một đơn có nhiều lý do: hiện lý do gấp nhất theo thứ tự hoàn tiền, có sự cố, tiền chưa rõ, quá hạn lấy, chờ xác nhận, cần chuẩn bị.
- Đơn giao hàng tận nơi từ trước: chưa có bước xử lý, chỉ nằm trong danh sách tất cả.
- Khoảng ngày không có đơn: vẫn trả đủ các ngày với số 0.
- Trùng mã đơn mới với mã cũ trong cùng shop: tạo mã khác, khách không thấy lỗi.
- Từ khóa có `%` hoặc `_`: tìm đúng ký tự đó.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Máy chủ quyết định lý do cần xử lý. Trình duyệt chỉ hiển thị.
- **FR-002**: Danh sách đơn của shop lọc, tìm và phân trang ở máy chủ. Trình duyệt không tải hết đơn của shop.
- **FR-003**: Doanh số là tổng `total_amount` của đơn hoàn tất theo `fulfilled_at` trong khoảng [từ, đến) giờ Việt Nam.
- **FR-004**: Tiền hoàn tính theo `completed_at` của khoản hoàn, ở cột riêng. Không gọi số nào là lợi nhuận.
- **FR-005**: Xem báo cáo là quyền riêng `report.read.*`. Chủ shop xem cả shop, quản lý chi nhánh xem chi nhánh mình.
- **FR-006**: Tiền cộng bằng số thập phân chính xác ở cơ sở dữ liệu.

## Success Criteria *(mandatory)*

- **SC-001**: Mọi đơn đang chờ người của shop đều có mặt trong danh sách cần xử lý, với đúng một lý do.
- **SC-002**: Tổng của các ngày bằng tổng của kỳ, và bằng tổng đơn hoàn tất tính tay trên dữ liệu mẫu.
- **SC-003**: Hai màn mới dùng được ở 360 px và bằng bàn phím.

## Assumptions

- Mọi shop dùng giờ Việt Nam. Múi giờ riêng từng shop không nằm trong P0.
- Xuất tệp báo cáo để sau pilot, khi biết chủ shop cần cột nào.
