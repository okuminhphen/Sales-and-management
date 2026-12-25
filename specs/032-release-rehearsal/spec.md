# Feature Specification: Diễn tập sao lưu, phục hồi và nâng cấp

**Feature Branch**: `feat/release-rehearsal`

**Created**: 2026-12-26

**Status**: Implemented

**Input**: [T03 và T34](../../docs/platform/todo.md). Theo [kế hoạch chuyển đổi M0–M4](../../docs/platform/database.md) và bài E trong [kế hoạch](../../docs/platform/plan.md).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Biết chắc bản sao lưu dùng được (Priority: P1)

Trước khi phát hành, người vận hành chạy một lệnh. Lệnh sao lưu database, phục hồi vào một database mới và so từng bảng.

**Why this priority**: Migration chỉ đi tới. Muốn quay lại thì chỉ có bản sao lưu, và bản sao lưu chưa thử thì chưa đáng tin.

**Independent Test**: Chạy lệnh trên database có đơn, tiền và tồn kho. Bản phục hồi khớp từng cột của từng bảng.

**Acceptance Scenarios**:

1. **Given** một database đang có người dùng, **When** chạy diễn tập, **Then** bản sao lưu và số đối chiếu lấy ở cùng một thời điểm, dù dữ liệu vẫn thay đổi.
2. **Given** bản phục hồi thiếu hoặc khác một giá trị, **When** so sánh, **Then** lệnh báo lỗi và nêu tên bảng, cột.
3. **Given** đã có database trùng tên bản sao, **When** chạy lệnh, **Then** lệnh dừng và không đụng tới database đó.

---

### User Story 2 - Biết trước nâng cấp sẽ đổi gì (Priority: P1)

Bản sao được nâng lên schema của bản sắp phát hành. Số đơn, tiền, tồn, lượt giữ hàng và quyền phải giữ nguyên.

**Independent Test**: Chạy trên database ở revision cũ có dữ liệu.

**Acceptance Scenarios**:

1. **Given** database ở revision cũ, **When** nâng cấp bản sao, **Then** biên bản liệt kê migration đã chạy, số tổng trước và sau, và các cột mà migration đã đổi giá trị.
2. **Given** một số tổng thay đổi, **When** so sánh, **Then** diễn tập không đạt.
3. **Given** nâng cấp xong, **When** kiểm tra như lúc API khởi động, **Then** API của bản này chấp nhận database.

---

### User Story 3 - Có biên bản để duyệt (Priority: P2)

1. **Given** diễn tập xong, **When** mở biên bản, **Then** có thời gian từng bước, mã băm của file sao lưu, số tổng và số trường hợp cần người quyết định. Biên bản không chứa dữ liệu khách hàng.

### Edge Cases

- Lệnh bị lỗi giữa chừng: bản sao do lệnh tạo ra vẫn được xóa.
- Muốn xem bản sao: giữ lại bằng `--keep`.
- Máy chỉ có Docker: dùng `pg_dump` trong container PostgreSQL.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Lệnh chỉ đọc database nguồn.
- **FR-002**: Lệnh chỉ xóa database do chính lần chạy đó tạo ra.
- **FR-003**: Hai báo cáo SQL trong `docs/sql/` chạy được trên PostgreSQL và chỉ đọc.
- **FR-004**: Có cách quay lại đã thử: API cũ chạy lại được trên bản sao lưu cũ, và bị chặn trên database đã nâng cấp.

## Success Criteria *(mandatory)*

- **SC-001**: Diễn tập từ revision 4, khi chưa có nhiều shop, tới revision hiện tại giữ nguyên mọi số tổng.
- **SC-002**: Người vận hành biết thời gian dừng cần có trước khi phát hành.

## Assumptions

- Chưa có dữ liệu thật. T03 được thử bằng dữ liệu do bộ test tích hợp của bản cũ tạo ra. Khi có dữ liệu thật phải chạy lại trên bản sao của nó.
- File sao lưu chứa dữ liệu khách hàng. Người vận hành chọn nơi lưu an toàn.
