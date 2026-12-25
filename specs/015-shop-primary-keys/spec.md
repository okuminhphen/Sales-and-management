# Feature Specification: Mỗi bản ghi của shop được nhận diện cùng với shop

**Feature Branch**: `feat/shop-primary-keys`

**Created**: 2026-12-25

**Status**: Implemented

**Input**: [T11c](../../docs/platform/todo.md): đổi khóa chính của các bảng thuộc shop sang `(store_id, id)` trước khi T12 thêm bảng.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Nền tảng có thể tách dữ liệu theo shop (Priority: P1)

Khi nền tảng lớn, người vận hành cần đặt dữ liệu của mỗi shop trọn vẹn ở một nơi. Muốn vậy, mỗi bản ghi phải được nhận diện bằng shop cùng với số của nó.

**Why this priority**: Việc này càng để muộn càng đắt, vì mỗi tính năng mới lại thêm bảng.

**Independent Test**: Đọc khóa chính của mọi bảng thuộc shop.

**Acceptance Scenarios**:

1. **Given** schema mới, **When** đọc khóa chính của các bảng thuộc shop, **Then** khóa nào cũng mở đầu bằng shop, trừ bảng cấp vai trò.
2. **Given** một bảng mới thuộc shop có khóa sai dạng, **When** chạy test, **Then** test báo đúng tên bảng.

---

### User Story 2 - Khách, nhân viên và chủ shop không thấy gì khác (Priority: P1)

Đặt hàng, thanh toán, giao hàng, chuyển kho và chat vẫn chạy như trước và không chậm đi.

**Why this priority**: Đây là thay đổi bên trong. Nó không được làm hỏng việc bán hàng.

**Independent Test**: Chạy toàn bộ test hiện có. Đo đọc và ghi trên 500.000 đơn với khóa cũ và khóa mới.

**Acceptance Scenarios**:

1. **Given** cùng một dữ liệu, **When** thêm đơn, xác nhận đơn hoặc tìm đơn theo số, **Then** thời gian nằm trong khoảng dao động của khóa cũ.
2. **Given** database đang có dữ liệu, **When** nâng cấp, **Then** mọi bản ghi giữ nguyên.

---

### User Story 3 - Lưu một bản ghi luôn kèm shop (Priority: P2)

Khi mã nguồn đọc một bản ghi rồi lưu lại, lệnh lưu nêu cả shop, nên không thể chạm vào bản ghi của shop khác.

**Independent Test**: Kiểm điều kiện lưu của từng model thuộc shop.

**Acceptance Scenarios**:

1. **Given** một bản ghi đã đọc, **When** lưu hoặc xóa, **Then** điều kiện gồm shop và số của bản ghi.

### Edge Cases

- Vai trò toàn nền tảng không thuộc shop nào nên bảng cấp vai trò giữ khóa cũ.
- Hai shop không bao giờ có hai bản ghi trùng số trong cùng một bảng.
- Thông báo từ cổng thanh toán hoặc hãng vận chuyển không nêu shop. Mã của chúng vẫn duy nhất trên mọi shop.
- Nâng cấp bị lỗi giữa chừng thì database trở về như trước.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Khóa chính của mọi bảng thuộc shop PHẢI mở đầu bằng shop, trừ bảng cấp vai trò.
- **FR-002**: Số của bản ghi PHẢI vẫn duy nhất trên mọi shop, và tìm bằng số đó PHẢI nhanh như trước.
- **FR-003**: Mọi quan hệ giữa các bảng PHẢI giữ nguyên số lượng, tên và quy tắc xóa.
- **FR-004**: Mã thanh toán, vận chuyển và sự kiện PHẢI vẫn duy nhất trên mọi shop.
- **FR-005**: Lưu hoặc xóa một bản ghi đã đọc PHẢI nêu shop của nó.
- **FR-006**: Nâng cấp PHẢI giữ nguyên mọi bản ghi.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% bảng thuộc shop có khóa đúng dạng, trừ bảng cấp vai trò.
- **SC-002**: Lượng dữ liệu ghi cho mỗi đơn và mỗi sản phẩm không tăng.
- **SC-003**: Nâng cấp database 500.000 đơn dưới 30 giây.

## Assumptions

- Chưa có server hay dữ liệu thật, nên được dừng API trong lúc nâng cấp.
- Thêm shop vào các câu truy vấn còn thiếu là T12b. Chia dữ liệu ra nhiều máy chủ chưa nằm trong kế hoạch.
