# Feature Specification: Chủ shop đăng sản phẩm theo ngành và nhập tồn

**Feature Branch**: `feat/product-form`

**Created**: 2026-12-25

**Status**: Implemented

**Input**: [T13](../../docs/platform/todo.md), phần khu quản trị. API đã có từ [spec 016](../016-product-options/spec.md).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Đăng một sản phẩm đúng ngành (Priority: P1)

Chủ shop chọn danh mục và loại hàng. Form chỉ hỏi những gì loại hàng đó cần: áo hỏi chất liệu, cỡ và màu, điện thoại hỏi hãng, mẫu máy và dung lượng, sofa hỏi số đo.

**Why this priority**: Form cũ chỉ có cỡ, nên shop điện tử và nội thất không đăng được hàng.

**Independent Test**: Đăng một áo hai cỡ hai màu, một điện thoại hai dung lượng khác giá và một sofa không có lựa chọn.

**Acceptance Scenarios**:

1. **Given** danh mục thời trang và loại Quần áo, **When** thêm cỡ M, L và màu Kem, **Then** form tự lập hai phân loại có mã SKU gợi ý, chủ shop sửa được mã, giá riêng hoặc bỏ bán từng cái.
2. **Given** thông tin chưa đủ, **When** lưu nháp, **Then** nháp được lưu. **When** đăng bán, **Then** form báo đúng ô còn thiếu và đưa con trỏ tới ô đầu tiên.
3. **Given** mã SKU đã có ở sản phẩm khác, **When** lưu, **Then** lỗi hiện ngay tại dòng SKU đó, nội dung đã nhập còn nguyên.

---

### User Story 2 - Sửa sản phẩm mà không mất dữ liệu (Priority: P1)

**Acceptance Scenarios**:

1. **Given** hai người mở cùng một sản phẩm, **When** người thứ hai lưu sau, **Then** họ được báo sản phẩm đã đổi, nội dung đang nhập còn nguyên, và họ tự chọn khi nào tải bản mới.
2. **Given** sản phẩm đã có tồn hoặc đơn, **When** sửa, **Then** thêm được giá trị mới như cỡ XL, không đổi được bộ lựa chọn, và form nói rõ lý do.
3. **Given** có thay đổi chưa lưu, **When** rời màn hình, tải lại trang hoặc hết phiên rồi quay lại trong cùng tab, **Then** nội dung còn nguyên kèm thông báo. Đóng tab thì trình duyệt hỏi trước.
4. **Given** ảnh tải lên lỗi sau khi sản phẩm đã lưu, **When** thử lại, **Then** chỉ gửi lại ảnh.

---

### User Story 3 - Nhập và sửa tồn (Priority: P1)

Chủ shop, quản lý chi nhánh và nhân viên kho nhập tồn cho từng SKU tại từng chi nhánh, kèm lý do.

**Acceptance Scenarios**:

1. **Given** SKU mới, **When** nhập 5 cái tại một chi nhánh, **Then** số có thể bán tăng 5.
2. **Given** mất mạng giữa chừng, **When** bấm gửi lại, **Then** chỉ tính một lần.
3. **Given** còn 2 cái, **When** giảm 3, **Then** bị từ chối kèm lý do.

---

### User Story 4 - Tìm sản phẩm trong shop lớn (Priority: P2)

**Acceptance Scenarios**:

1. **Given** nhiều trang sản phẩm, **When** tìm theo tên hoặc SKU, lọc trạng thái hoặc danh mục, **Then** kết quả đúng trên toàn shop, không chỉ trang đang xem.

### Edge Cases

- Sản phẩm từ form cũ chưa có loại hàng. Form yêu cầu chọn loại rồi mới lưu được, giữ cỡ, SKU và mô tả cũ.
- Đổi danh mục sang hồ sơ khác thì phải chọn lại loại hàng. Ô trùng tên giữ nội dung.
- Quá 100 phân loại thì form không cho thêm giá trị và nói rõ giới hạn.
- Số thập phân gõ bằng dấu phẩy hoặc dấu chấm đều nhận.
- Danh mục chưa có thì form dẫn tới màn hình Danh mục.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Form PHẢI dựng từ hồ sơ do máy chủ trả về. Thêm loại hàng mới không cần sửa web.
- **FR-002**: Lỗi máy chủ trả về PHẢI hiện tại ô gây lỗi, bằng tiếng Việt, và nội dung đã nhập PHẢI còn nguyên.
- **FR-003**: Lưu bằng phiên bản đã đọc. Khi phiên bản cũ, web KHÔNG tự ghi đè và KHÔNG tự bỏ nội dung đang nhập.
- **FR-004**: Mỗi lần nhập tồn dùng một khóa chống trùng, gửi lại cùng nội dung thì dùng lại khóa.
- **FR-005**: Danh sách PHẢI tìm, lọc và chia trang ở máy chủ.
- **FR-006**: Mọi thao tác PHẢI làm được bằng bàn phím, có nhãn, và dùng được ở 360, 768, 1440 px.
- **FR-007**: Nhân viên bán hàng KHÔNG thấy nút sửa tồn.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Đăng được cả 18 loại hàng bằng cùng một form.
- **SC-002**: Một áo hai cỡ hai màu có tồn đăng xong mà không rời màn hình sản phẩm.

## Assumptions

- Trang mua hàng còn đọc sản phẩm theo cỡ cho tới T13b, nên sản phẩm có lựa chọn khác cỡ chưa mua được ở trang khách.
- Ảnh theo từng màu chưa có. Mỗi sản phẩm có tối đa năm ảnh dùng chung.
