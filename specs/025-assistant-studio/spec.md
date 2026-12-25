# Feature Specification: Chọn phương án của trợ lý trong Studio

**Feature Branch**: `feat/assistant-studio`

**Created**: 2026-12-25

**Status**: Implemented

**Input**: [T23, T24](../../docs/platform/todo.md), theo [spec sản phẩm của trợ lý](../../docs/platform/specs/store-builder.md) và [phần máy chủ](../024-store-assistant/spec.md).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Chọn một trong ba trang (Priority: P1)

Chủ shop mô tả ý muốn, chờ dưới một phút và nhận ba trang. Mỗi trang xem được trang chủ, danh sách và chi tiết ở hai khổ màn hình.

**Why this priority**: Đây là lý do có trợ lý.

**Independent Test**: Mở Studio của một shop chưa có hàng, gửi mô tả, xem cả ba trang.

**Acceptance Scenarios**:

1. **Given** Studio của shop, **When** gửi mô tả, **Then** thấy trạng thái đang làm và nút hủy, sau đó là ba phương án với lý do, điểm cần cân nhắc và một gợi ý.
2. **Given** shop chưa có hàng, **When** xem thử, **Then** có hàng minh họa gắn nhãn ở cả ba trang, không mua được, không có gì ghi vào shop.
3. **Given** shop đã có hàng, **When** xem thử, **Then** thấy hàng thật.
4. **Given** đóng tab khi đang chạy, **When** mở lại Studio, **Then** thấy đúng phiên đó.

---

### User Story 2 - Sửa bằng lời và quay lại (Priority: P1)

**Acceptance Scenarios**:

1. **Given** một phương án, **When** khóa màu và viết "đưa thông số lên đầu", **Then** có thêm một bản, ghi rõ phần đã đổi, bản cũ còn nguyên.
2. **Given** nhiều bản, **When** chọn lại bản cũ, **Then** xem được ngay, không gọi mô hình.
3. **Given** yêu cầu mơ hồ, **When** gửi, **Then** thấy câu hỏi của trợ lý và nội dung cũ để sửa.

---

### User Story 3 - Dùng một bản làm nháp (Priority: P1)

**Acceptance Scenarios**:

1. **Given** một phương án, **When** bấm Dùng bản này, **Then** nháp là bản đó, lịch sử ghi nguồn trợ lý, trang đang mở bán không đổi, và sửa tay tiếp được.
2. **Given** nháp đã đổi ở tab khác, **When** bấm Dùng bản này, **Then** được báo nháp đã đổi, không ghi đè, mở được phiên mới.
3. **Given** mất mạng sau khi bấm, **When** bấm lại, **Then** chỉ có một nháp mới.
4. **Given** một nhóm hàng trong phương án vừa bị xóa, **When** bấm Dùng bản này, **Then** bị từ chối kèm chỗ sai.

### Edge Cases

- Trợ lý tắt, lỗi hoặc hết hạn mức: dùng tiếp ba mẫu có sẵn trên thiết bị, ghi rõ là mẫu có sẵn.
- Có nội dung sửa tay chưa lưu: phương án thay cả trang, nên phải xác nhận trước khi dùng.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Áp một phương án PHẢI là một giao dịch: kiểm chủ shop, phiên, phiên bản nền và nội dung, ghi bản nháp mới nguồn `agent`, chuyển phiên sang `applied`.
- **FR-002**: Trợ lý KHÔNG BAO GIỜ đổi trang đang mở bán.
- **FR-003**: Hàng minh họa PHẢI chỉ nằm trên trình duyệt, có nhãn ở trang xem thử, và chỉ dùng khi shop chưa có sản phẩm nào đang bán.
- **FR-004**: Màn hình PHẢI hỏi trạng thái với khoảng chờ tăng dần, dừng khi lượt kết thúc hoặc rời màn hình.
- **FR-005**: Chọn, so sánh và quay lại KHÔNG ĐƯỢC gọi mô hình.

## Success Criteria *(mandatory)*

- **SC-001**: Chủ shop chưa có hàng xem được ba trang và lưu nháp chỉ với một lần mô tả.
- **SC-002**: Hai tab cùng áp hoặc cùng sửa chỉ tạo tối đa một nháp cho mỗi lần áp hợp lệ.

## Assumptions

- Hàng minh họa là dữ liệu tĩnh của bốn giải pháp, dùng chung cho mọi khung xem thử trong Studio.
