# Feature Specification: Sản phẩm có lựa chọn theo ngành, giá theo SKU và điểm nhận có tồn

**Feature Branch**: `feat/product-options`

**Created**: 2026-12-25

**Status**: Implemented

**Input**: [T12](../../docs/platform/todo.md): lựa chọn sản phẩm, SKU, thuộc tính và điểm nhận có tồn. Quy tắc nghiệp vụ nằm ở [danh mục theo ngành](../../docs/platform/specs/industry-catalog.md), 18 loại hàng đã chốt ở [T02](../011-storefront-contract/contracts/product-profiles.md).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Chủ shop đăng hàng đúng với ngành của mình (Priority: P1)

Chủ shop chọn nhóm hàng, loại hàng, điền thông tin mà loại đó cần rồi khai các lựa chọn khách sẽ chọn. Mỗi tổ hợp có mã hàng riêng và có thể có giá riêng. Hàng không có lựa chọn, như một chiếc bàn, có đúng một mã.

**Why this priority**: Trước đây sản phẩm chỉ có cỡ, nên shop điện tử và nội thất không đăng được hàng.

**Independent Test**: Tạo áo theo cỡ và màu, bàn không có lựa chọn, điện thoại hai mức dung lượng khác giá.

**Acceptance Scenarios**:

1. **Given** nhóm hàng nội thất, **When** tạo bàn rộng 180 cm không có lựa chọn, **Then** sản phẩm có một SKU và khách lọc rộng tối đa 180 cm thấy nó (C2).
2. **Given** thông tin bắt buộc còn thiếu, **When** lưu nháp, **Then** lưu được. **When** mở bán, **Then** hệ thống chỉ ra từng chỗ còn thiếu.
3. **Given** hai người cùng sửa một phiên bản, **When** cả hai lưu, **Then** người lưu sau được báo tải lại và không ghi đè.
4. **Given** hai shop khác nhau, **When** dùng cùng địa chỉ và mã hàng, **Then** cả hai đều được. Nhóm hàng, chi nhánh hay SKU của shop khác bị từ chối (C4).

---

### User Story 2 - Khách lọc ra đúng món mua được (Priority: P1)

Khách lọc theo cỡ, màu, giá và còn hàng. Mỗi kết quả có ít nhất một SKU thỏa mọi điều kiện cùng lúc.

**Independent Test**: Áo M kem hết, M đen còn, L kem còn. Lọc M, kem, còn hàng.

**Acceptance Scenarios**:

1. **Given** áo như trên, **When** lọc M, kem, còn hàng, **Then** không có áo này (C1).
2. **Given** shop tổng hợp, **When** chưa chọn nhóm, **Then** chỉ lọc được nhóm, giá và còn hàng. **When** chọn nhóm, **Then** có thêm điều kiện của nhóm đó (C6).
3. **Given** hàng còn trong kho không giao khách hoặc đang được giữ cho đơn khác, **When** khách xem, **Then** hàng đó không tính là còn.

---

### User Story 3 - Đơn đã đặt không đổi theo sản phẩm (Priority: P1)

Dòng đơn giữ tên, giá và mọi lựa chọn lúc đặt.

**Acceptance Scenarios**:

1. **Given** đơn mua điện thoại 256 GB có giá riêng, **When** chủ shop đổi tên và giá, **Then** đơn giữ nguyên (C3).
2. **Given** SKU đã có trong kho, giỏ hoặc đơn, **When** chủ shop bỏ nó khỏi sản phẩm, **Then** SKU ngừng bán và không bị xóa. Thêm lại đúng tổ hợp thì SKU cũ bán tiếp.

---

### User Story 4 - Chọn nơi khách đến nhận (Priority: P2)

Chủ shop bật hoặc tắt nhận hàng cho từng chi nhánh, và nhập tồn cho từng SKU tại từng nơi.

**Acceptance Scenarios**:

1. **Given** chi nhánh tắt nhận hàng, **When** khách đặt nhận tại đó, **Then** bị từ chối và chi nhánh không có trong danh sách.
2. **Given** một lệnh nhập tồn bị gửi lại, **When** cùng khóa, **Then** tồn chỉ thay đổi một lần.

### Edge Cases

- “Đen” và “đen” là một giá trị. Tổ hợp ghi theo thứ tự khác vẫn là một tổ hợp.
- Hai SKU đổi mã cho nhau trong một lần lưu vẫn được.
- Bộ lựa chọn, ví dụ cỡ và màu, không đổi được khi đã có SKU phát sinh tồn hoặc giao dịch.
- Sản phẩm tạo bằng form cũ đọc được ở API mới, chưa có loại hàng cho tới khi lưu lại.
- Có người cho SKU vào giỏ đúng lúc SKU bị xóa: chủ shop được báo tải lại, lần sau SKU được giữ và ngừng bán.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Loại hàng, thông tin và lựa chọn được phép lấy từ hồ sơ của nhóm hàng trên máy chủ, không lấy từ yêu cầu gửi lên.
- **FR-002**: Mỗi SKU chọn đúng một giá trị cho mỗi lựa chọn của sản phẩm. Database từ chối giá trị của sản phẩm hoặc shop khác.
- **FR-003**: Giá bán là giá riêng của SKU, không có thì lấy giá sản phẩm. Giỏ, thanh toán và danh sách dùng cùng quy tắc.
- **FR-004**: Lưu sản phẩm là một giao dịch gồm thông tin, lựa chọn, SKU và sự kiện catalog.
- **FR-005**: Mọi thay đổi vào nội dung mà form lưu, kể cả từ form cũ, tăng số phiên bản. Ảnh lưu riêng nên không tăng, và lưu sản phẩm không bao giờ đụng tới ảnh.
- **FR-006**: Bộ lọc không thuộc nhóm hàng đang xem bị từ chối và nêu tên bộ lọc.
- **FR-007**: Trang công khai không trả mã SKU và số tồn, chỉ trả còn hay hết.
- **FR-008**: Chỉ người có quyền quản lý catalog tạo hoặc sửa sản phẩm. Nhân viên kho chỉ sửa tồn ở chi nhánh được giao.
- **FR-009**: Dữ liệu cũ được giữ. Cỡ hiện có thành lựa chọn đầu tiên của sản phẩm, mọi chi nhánh hiện có tiếp tục nhận khách.

### Key Entities

- **Lựa chọn**: điều khách chọn, ví dụ cỡ, màu, dung lượng, thuộc một sản phẩm.
- **Giá trị**: M, Kem, 256 GB, thuộc một lựa chọn.
- **SKU**: một tổ hợp giá trị bán được, có mã, giá riêng nếu cần và tồn theo chi nhánh.

## Success Criteria *(mandatory)*

- **SC-001**: C1, C2, C3, C4 và C6 có test chạy qua HTTP với PostgreSQL thật.
- **SC-002**: Nâng cấp database có dữ liệu giữ đủ SKU, cỡ và lựa chọn trong đơn.
- **SC-003**: Danh sách của shop vài chục sản phẩm trả lời dưới 10 ms, shop 20.000 sản phẩm dưới 0,5 giây trên máy phát triển.
- **SC-004**: Thêm một loại hàng không cần thêm bảng hoặc API.

## Assumptions

- Giao diện chưa đổi. Form theo ngành và trang sản phẩm mới là [T13](../../docs/platform/todo.md).
- Khi T13 xong, API sản phẩm và SKU theo cỡ kiểu cũ cùng bảng `sizes` được bỏ.
- Ảnh vẫn dùng API ảnh sản phẩm hiện có.
