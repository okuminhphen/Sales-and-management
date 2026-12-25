# Feature Specification: Danh sách đơn và sản phẩm mở nhanh ở shop lớn

**Feature Branch**: `feat/list-indexes`

**Created**: 2026-12-25

**Status**: Implemented

**Input**: [T11b](../../docs/platform/todo.md): thêm index cho danh sách đơn và sản phẩm của một shop, đo cả tốc độ ghi trước khi chốt.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Chủ shop lớn mở danh sách đơn (Priority: P1)

Lan có một shop với 300.000 đơn. Mỗi lần mở trang đơn hàng, Lan thấy ngay các đơn mới nhất, dù shop đã bán nhiều năm và nền tảng còn 2.000 shop khác.

**Why this priority**: Chủ shop mở trang này nhiều lần mỗi ngày. Hiện càng bán nhiều thì trang càng chậm.

**Independent Test**: Nạp một shop 300.000 đơn cạnh 2.000 shop nhỏ, đo thời gian đọc trang đầu và trang 100.

**Acceptance Scenarios**:

1. **Given** shop có 300.000 đơn, **When** chủ shop mở trang đầu hoặc trang 100, **Then** database trả danh sách trong dưới 5 ms.
2. **Given** shop chỉ có vài trăm đơn, **When** mở trang đơn hàng, **Then** không chậm hơn trước.

---

### User Story 2 - Nhân viên chi nhánh và khách xem đơn của mình (Priority: P1)

Hùng quản lý một chi nhánh ít đơn, còn Mai là khách đã lâu không mua. Cả hai mở danh sách đơn của mình nhanh như chủ shop.

**Why this priority**: Đơn của họ nằm rải rác hoặc rất cũ. Cách chỉ tối ưu cho chủ shop làm hai danh sách này chậm đi.

**Independent Test**: Đo danh sách của chi nhánh lớn, chi nhánh nhỏ, chi nhánh đã đóng, khách mua nhiều và khách đã ngừng mua.

**Acceptance Scenarios**:

1. **Given** một chi nhánh đóng cửa từ lâu, **When** xem đơn của chi nhánh đó, **Then** nhanh hơn hoặc bằng trước khi thay đổi.
2. **Given** một khách đã ngừng mua, **When** khách xem đơn của mình, **Then** nhanh hơn hoặc bằng trước khi thay đổi.

---

### User Story 3 - Bán hàng không chậm đi (Priority: P1)

Đặt đơn, xác nhận đơn và thêm sản phẩm vẫn nhanh như trước.

**Why this priority**: Mỗi chỉ mục đều phải cập nhật khi ghi. Đọc nhanh hơn mà đặt đơn chậm đi thì không đáng.

**Independent Test**: Thêm 20.000 đơn, xác nhận 20.000 đơn và thêm 10.000 sản phẩm, trước và sau thay đổi.

**Acceptance Scenarios**:

1. **Given** cùng một lượng dữ liệu, **When** thêm đơn, xác nhận đơn hoặc thêm sản phẩm, **Then** thời gian nằm trong khoảng dao động của lần đo trước thay đổi.

### Edge Cases

- Hai đơn đặt cùng một giây vẫn có thứ tự cố định, nên chuyển trang không lặp hoặc mất đơn.
- Gợi ý sản phẩm của trợ lý AI cũng đọc đơn cũ của khách, và không được chậm đi.
- Lọc sản phẩm theo danh mục dùng chung chỉ mục với danh sách sản phẩm.
- Số tổng của danh sách vẫn phải đếm mọi đơn của shop, nên không nhanh hơn ở shop rất lớn.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Danh sách đơn của cả shop, của một chi nhánh và của một khách PHẢI đọc đúng thứ tự hiển thị mà không cần sắp xếp lại.
- **FR-002**: Danh sách sản phẩm đang bán của một shop PHẢI đọc đúng thứ tự hiển thị mà không cần sắp xếp lại.
- **FR-003**: Nội dung, thứ tự và số tổng của mọi danh sách PHẢI giữ nguyên.
- **FR-004**: Nâng cấp PHẢI giữ nguyên mọi bản ghi.
- **FR-005**: Test PHẢI báo lỗi khi một danh sách không còn dùng được chỉ mục của nó.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Shop 300.000 đơn: trang đầu và trang 100 đọc dưới 5 ms ở cả ba danh sách đơn.
- **SC-002**: 0 danh sách chậm hơn trước thay đổi.
- **SC-003**: Lượng dữ liệu ghi thêm cho mỗi đơn và mỗi sản phẩm tăng không quá 10%.

## Assumptions

- Chưa có server hay dữ liệu thật, nên được dừng API trong lúc nâng cấp.
- Số đo lấy trên máy phát triển, dùng để so các phương án với nhau. Không phải cam kết cho máy chủ thật.
- Đếm tổng số đơn nhanh hơn là việc riêng, vì phải đổi cách hiển thị số trang.
