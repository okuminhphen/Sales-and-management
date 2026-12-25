# Feature Specification: Chủ shop cấp quyền nhân viên

**Feature Branch**: `feat/staff-grants`

**Created**: 2026-12-24

**Status**: Implemented

**Input**: [T06b](../../docs/platform/todo.md): `PUT /stores/:storeId/staff/:employeeId/grants` để chủ shop cấp quyền nhân viên. Tiếp nối
[khu quản trị theo shop](../008-store-scope-admin/spec.md): nhân viên của shop mới chưa làm việc được vì chưa có chỗ nào cấp quyền cho họ.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Chủ shop giao việc cho nhân viên (Priority: P1)

Minh là chủ shop Mây. Minh mở hồ sơ của An ở chi nhánh Quầy, chọn vai trò Nhân viên bán hàng và lưu. An đăng nhập khu quản trị của Mây và xử lý được
đơn của Quầy.

**Why this priority**: Hiện chỉ chạy lệnh trên database mới cấp được quyền. Không có phần này thì chỉ chủ shop dùng được khu quản trị.

**Independent Test**: Hai shop có hai chủ. Mỗi chủ cấp từng vai trò cho nhân viên của mình, nhân viên đăng nhập và làm việc, rồi thử ở shop kia.

**Acceptance Scenarios**:

1. **Given** An là nhân viên đang làm ở Quầy và đã liên kết tài khoản, **When** Minh cấp vai trò, **Then** An đăng nhập được và chỉ làm được việc của vai trò đó tại Quầy.
2. **Given** An đang bán hàng, **When** Minh đổi sang vai trò kho, **Then** quyền xử lý đơn mất và quyền kho có hiệu lực từ yêu cầu tiếp theo.
3. **Given** Minh bấm lưu hai lần, **When** lần thứ hai tới nơi, **Then** kết quả giống lần đầu và lịch sử cấp quyền không đổi.
4. **Given** chủ của Nếp, **When** cấp quyền cho nhân viên của Mây, **Then** nhận câu trả lời như nhân viên không tồn tại.

---

### User Story 2 - Thu hồi quyền có hiệu lực ngay (Priority: P1)

An nghỉ việc hoặc chuyển chỗ. Minh thu hồi quyền và An không làm được gì thêm trong khu quản trị.

**Why this priority**: Người đã nghỉ mà còn xem được đơn là lộ dữ liệu khách.

**Independent Test**: Nhân viên đang có phiên bị thu hồi theo từng cách: bỏ vai trò, gỡ tài khoản, chuyển chi nhánh, ngừng hồ sơ.

**Acceptance Scenarios**:

1. **Given** An đang đăng nhập, **When** Minh chọn không có quyền và lưu, **Then** thao tác tiếp theo của An bị từ chối.
2. **Given** An có vai trò, **When** Minh gỡ hoặc đổi tài khoản liên kết, **Then** vai trò của tài khoản cũ ở Mây bị xóa. Liên kết lại sau đó không tự có quyền.
3. **Given** An có vai trò ở Quầy, **When** Minh chuyển An sang Kho, **Then** An không còn quyền ở Quầy và chưa có quyền ở Kho.
4. **Given** An còn làm ở Nếp, **When** Minh thu hồi quyền ở Mây, **Then** quyền của An ở Nếp giữ nguyên.

---

### User Story 3 - Liên kết tài khoản bằng email (Priority: P1)

An đăng ký tài khoản bằng email. Minh nhập email đó vào hồ sơ của An để liên kết.

**Why this priority**: Màn hình hiện hỏi mã số tài khoản. Không trang nào hiện mã đó, nên chủ shop không liên kết được và cũng không cấp quyền được.

**Independent Test**: Liên kết bằng email đúng, email chưa đăng ký, email đã thuộc nhân viên khác của shop.

**Acceptance Scenarios**:

1. **Given** An có tài khoản đang hoạt động, **When** Minh nhập email với chữ hoa bất kỳ, **Then** hồ sơ của An gắn với tài khoản đó và chưa có quyền gì.
2. **Given** email chưa đăng ký, chưa xác minh hoặc tài khoản bị khóa, **When** Minh liên kết, **Then** nhận cùng một câu trả lời và hồ sơ không đổi.

### Edge Cases

- Nhân viên chưa liên kết tài khoản hoặc đã ngừng làm: không cấp được, màn hình nói rõ cần làm gì.
- Nhân viên vừa bị chuyển chi nhánh ở một cửa sổ khác: từ chối, không cấp nhầm sang chi nhánh mới.
- Chủ shop gửi vai trò khách hàng, quản trị hệ thống, chủ shop hoặc vai trò tự tạo: từ chối.
- Database chưa chạy lại lệnh seed: vai trò chưa có quyền gì nên không được chọn, màn hình báo rõ.
- Đổi vai trò khi nhân viên đang mở trang: quyền đổi ngay, menu đổi sau khi đăng nhập lại.
- Quản lý chi nhánh ghi trong hồ sơ chi nhánh không kèm quyền. Quyền chỉ đến từ vai trò được cấp.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Chỉ người có quyền quản lý nhân sự của cả shop ĐƯỢC xem và thay quyền nhân viên. Hiện là chủ shop, và quản trị hệ thống ở HappyShop.
- **FR-002**: Vai trò cấp được PHẢI thuộc danh sách cố định: quản lý chi nhánh, nhân viên bán hàng, nhân viên kho.
- **FR-003**: Vai trò PHẢI gắn với chi nhánh hiện tại của nhân viên. Mỗi nhân viên có tối đa một vai trò trong một shop.
- **FR-004**: Lệnh cấp quyền PHẢI thay toàn bộ quyền của nhân viên trong shop đó, chạy lại không đổi gì, và không chạm quyền ở shop khác hoặc quyền nền tảng.
- **FR-005**: Quyền chỉ cấp được cho nhân viên đang làm đã liên kết tài khoản đang hoạt động.
- **FR-006**: Gỡ hoặc đổi tài khoản liên kết PHẢI xóa quyền của tài khoản cũ trong shop.
- **FR-007**: Mỗi vai trò PHẢI có sẵn bộ quyền tối thiểu khi cài đặt, không vượt bảng vai trò của [store-access](../../docs/platform/specs/store-access.md).
- **FR-008**: Mỗi lần cấp PHẢI lưu người cấp và thời điểm. Mọi lần gọi, kể cả bị từ chối, PHẢI có dòng audit không chứa dữ liệu cá nhân.
- **FR-009**: Nhân viên bán hàng và nhân viên kho PHẢI vào được khu quản trị và chỉ thấy màn hình của việc mình.
- **FR-010**: Liên kết tài khoản PHẢI nhận email đã xác minh. Câu trả lời không cho biết vì sao email không dùng được.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Chủ shop mới đưa được một nhân viên vào làm việc mà không cần ai chạy lệnh trên database.
- **SC-002**: 0 quyền của shop này được cấp, đọc hoặc thu hồi từ shop khác.
- **SC-003**: Quyền bị thu hồi mất hiệu lực ở yêu cầu tiếp theo, trong cả bốn cách thu hồi.
- **SC-004**: 0 màn hình trong menu của nhân viên trả lời từ chối truy cập khi mở.

## Assumptions

- Nhân viên tự đăng ký tài khoản trước. Gửi lời mời qua email chưa có.
- Chăm sóc khách hàng chưa cấp được, vì chưa có API và màn hình trả lời khách.
- Quyền xem và sửa hồ sơ nhân viên của quản lý chi nhánh chưa cấp. Hồ sơ có lương và chưa có màn hình cho họ.
- Một người quản lý nhiều chi nhánh chưa được hỗ trợ. Khu quản trị hiện chỉ làm việc với một chi nhánh.
- Chưa có môi trường đang chạy ([ADR-0003](../../docs/adr/0003-multi-store-platform.md)). Database local cần chạy lại `db:seed`.
