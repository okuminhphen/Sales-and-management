# Feature Specification: Đủ bốn giải pháp

**Feature Branch**: `feat/four-solutions`

**Created**: 2026-12-25

**Status**: Implemented

**Input**: [T16, T17 và T18](../../docs/platform/todo.md). Shop mở bán được từ [spec 022](../022-publish-shop/spec.md), nhưng hai khối `pickup` và `compare` trong mẫu nội thất và điện tử chưa hiện, và khối tìm nhanh của shop tổng hợp không có tác dụng.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Mua đồ nội thất và tự tới lấy (Priority: P1)

Khách xem sofa của shop Nếp Nhà, biết ngay món đó có vừa chỗ không, lấy ở đâu và phải tự lo xe chở.

**Acceptance Scenarios**:

1. **Given** một sofa không có lựa chọn, đủ ba chiều, **When** mở trang sản phẩm, **Then** thấy một dòng kích thước rộng, sâu, cao, các điểm nhận và câu "Bạn tự bố trí vận chuyển" ở trước nút thêm vào giỏ.
2. **Given** trang có khối điểm nhận hàng, **When** khách mở trang, **Then** thấy tên và địa chỉ các chi nhánh nhận hàng. Kho không cho nhận không xuất hiện.
3. **Given** shop chưa có điểm nhận, **When** mở trang, **Then** khối tự ẩn.

---

### User Story 2 - So sánh hai máy (Priority: P1)

**Acceptance Scenarios**:

1. **Given** hai điện thoại đang bán, **When** mở khối so sánh, **Then** thấy giá, lựa chọn, tình trạng hàng và mọi thông số của cả hai trong một bảng.
2. **Given** chỉ một máy khai bảo hành 0 tháng, **When** so sánh, **Then** máy đó ghi "0 tháng", máy kia ghi "Chưa công bố".
3. **Given** shop chỉ có một máy của loại đó, **When** mở trang, **Then** khối tự ẩn.
4. **Given** màn hình 360 px, **When** cuộn bảng xuống, **Then** tên hai máy vẫn nhìn thấy.

---

### User Story 3 - Shop tổng hợp tìm theo nhóm (Priority: P2)

**Acceptance Scenarios**:

1. **Given** shop tổng hợp, **When** chủ shop thêm khối tìm nhanh, **Then** phải chọn một nhóm hàng, và chỉ thấy điều kiện mà hàng trong nhóm có.
2. **Given** khối đó đã mở, **When** khách chọn một giá trị, **Then** tới danh sách của đúng nhóm với điều kiện đã đặt.
3. **Given** cùng một mã điện thoại ở shop tổng hợp và shop điện tử, **When** một shop bán hết, đổi giá hoặc đổi trang, **Then** shop kia không đổi.

### Edge Cases

- Một trong hai máy bị ngừng bán khi khách đang so sánh: báo ở đúng máy đó, chọn máy khác được.
- Ảnh hỏng hoặc hết hàng: trang vẫn đọc được, món hết hàng không thêm vào giỏ được.
- Nhóm của khối tìm nhanh bị xóa: danh sách việc cần làm chỉ đúng khối đó.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Chỉ hai sản phẩm cùng loại PHẢI được đặt cạnh nhau, và loại đó phải khai báo là so sánh được.
- **FR-002**: Thông tin không khai PHẢI ghi "Chưa công bố", không suy ra số 0 hay "Không".
- **FR-003**: Việc khách phải tự chở PHẢI là khai báo của loại hàng, không phải điều kiện theo ngành ở giao diện.
- **FR-004**: Ở shop tổng hợp, khối tìm nhanh PHẢI có nhóm hàng, kiểm ở máy chủ.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: C1 tới C7 có test tự động. F1 chạy trên cả bốn giải pháp.
- **SC-002**: Thêm một loại hàng mới chỉ cần khai báo và một dòng dữ liệu mẫu.

## Assumptions

- Danh sách chọn để so sánh lấy tối đa 100 máy, xếp theo tên. Shop có nhiều hơn vẫn so sánh được trong 100 máy này và được báo rõ.
- Tồn theo từng điểm nhận hiện ở bước đặt hàng, thuộc T26.
