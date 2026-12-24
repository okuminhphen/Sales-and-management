# Feature Specification: Lệnh ghi nào cũng phải nêu shop

**Feature Branch**: `feat/store-scope-required`

**Created**: 2026-12-24

**Status**: Implemented

**Input**: [T09b](../../docs/platform/todo.md): bỏ mặc định `store_id = happyshop` trong DB và trong `shopScope()` để mọi lệnh ghi thiếu shop đều lỗi.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Dữ liệu của shop không lạc sang HappyShop (Priority: P1)

Minh bán hàng ở Mây. Một tính năng mới quên ghi dữ liệu này thuộc shop nào. Thao tác phải báo lỗi ngay khi thử, thay vì chạy êm rồi để dữ liệu của Mây
nằm trong HappyShop.

**Why this priority**: Ghi nhầm shop mà không báo lỗi thì chỉ lộ ra khi chủ shop thấy thiếu đơn, hoặc thấy đơn lạ. Lúc đó khó biết bản ghi nào sai.

**Independent Test**: Thử ghi vào từng loại dữ liệu bán hàng mà không nêu shop.

**Acceptance Scenarios**:

1. **Given** một lệnh ghi không nêu shop, **When** ghi vào bất kỳ dữ liệu bán hàng nào, **Then** bị từ chối và không có gì được lưu.
2. **Given** lập trình viên viết một lệnh ghi mới và quên shop, **When** kiểm tra kiểu hoặc chạy test, **Then** lỗi hiện ra trước khi mã được hợp nhất.
3. **Given** mọi tính năng đang có, **When** dùng ở HappyShop và ở shop khác, **Then** chạy như trước.

---

### User Story 2 - Nâng cấp không mất dữ liệu (Priority: P1)

Người vận hành đang có database của phiên bản trước. Sau khi nâng cấp, mọi bản ghi vẫn thuộc đúng shop như cũ.

**Why this priority**: Thay đổi chạm vào mọi bảng bán hàng.

**Independent Test**: Tạo dữ liệu ở phiên bản trước, nâng cấp, rồi so từng shop.

**Acceptance Scenarios**:

1. **Given** database phiên bản trước có dữ liệu của hai shop, **When** nâng cấp, **Then** số bản ghi và shop của từng bản ghi giữ nguyên.
2. **Given** database chưa nâng cấp, **When** khởi động API mới, **Then** API từ chối chạy và báo thiếu migration.

### Edge Cases

- Địa chỉ không nêu shop (`/`, `/admin` và API cũ) vẫn là HappyShop. Shop được xác định ở lớp HTTP rồi truyền xuống, không dựa vào DB.
- Quyền toàn nền tảng không thuộc shop nào, nên vẫn được để trống shop.
- Dữ liệu dùng chung như tài khoản, kích thước và phương thức thanh toán không có shop.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Mọi lệnh ghi dữ liệu bán hàng không nêu shop PHẢI bị từ chối, kể cả lệnh chạy thẳng vào database.
- **FR-002**: Thiếu shop khi ghi qua model PHẢI là lỗi kiểu lúc biên dịch.
- **FR-003**: Nâng cấp PHẢI giữ nguyên shop của mọi bản ghi đang có.
- **FR-004**: Dữ liệu dùng để kiểm thử PHẢI nêu shop như mã chạy thật.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 0 loại dữ liệu bán hàng còn tự gán shop.
- **SC-002**: 100% test hiện có vẫn đạt sau khi bỏ mặc định.
- **SC-003**: Nâng cấp một database có dữ liệu xong trong một lệnh, 0 bản ghi đổi shop.

## Assumptions

- Chưa có server hay dữ liệu thật, nên không cần chạy song song hai phiên bản.
- Lọc theo shop trong mọi câu đọc và sửa là việc riêng, không nằm trong thay đổi này.
