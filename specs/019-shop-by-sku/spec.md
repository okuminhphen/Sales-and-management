# Feature Specification: Khách tìm và mua đúng SKU

**Feature Branch**: `feat/shop-by-sku`

**Created**: 2026-12-25

**Status**: Implemented

**Input**: [T13b](../../docs/platform/todo.md), phần trang mua hàng. Chủ shop đã đăng được hàng theo ngành từ [spec 018](../018-product-form/spec.md).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Mua một SKU có nhiều lựa chọn (Priority: P1)

Khách chọn cỡ và màu, hoặc dung lượng, hoặc không phải chọn gì với hàng một phiên bản. Giá và tình trạng còn hàng theo đúng SKU đang chọn.

**Why this priority**: Trang khách chỉ hiểu cỡ, nên điện thoại hai dung lượng và bàn không có lựa chọn đều không mua được.

**Independent Test**: Thêm vào giỏ một áo M màu Kem, một điện thoại 256 GB giá riêng và một bàn không có lựa chọn.

**Acceptance Scenarios**:

1. **Given** áo Kem M còn hàng, L hết, **When** chọn Kem, **Then** nút L ghi "Hết hàng" và không chọn được.
2. **Given** bản 128 GB giá 8.490.000 và 256 GB giá 9.490.000, **When** đổi sang 256 GB, **Then** giá và tồn đổi theo, giỏ ghi đúng 256 GB và giá của nó.
3. **Given** bàn một phiên bản, **When** mở trang, **Then** thêm vào giỏ được ngay, giỏ và thanh toán không hiện dòng lựa chọn trống.
4. **Given** cỡ XL đang bán nhưng không có màu Kem, **When** đang chọn Kem, **Then** XL ghi "Không có", khác với hết hàng.

---

### User Story 2 - Lọc ra đúng hàng mua được (Priority: P1)

**Acceptance Scenarios**:

1. **Given** áo có Kem M hết hàng và Đen M còn, **When** lọc màu Kem, cỡ M, còn hàng, **Then** áo không hiện, vì không có SKU nào thỏa cả ba.
2. **Given** shop nội thất, **When** nhập bề ngang tối đa 180, **Then** thấy sofa 180 cm, không thấy 181 cm.
3. **Given** shop tổng hợp, **When** chưa chọn nhóm, **Then** chỉ có lọc giá và còn hàng. **When** chọn nhóm điện thoại, **Then** có hãng và dung lượng.
4. **Given** đang lọc, **When** gửi địa chỉ trang cho người khác hoặc bấm quay lại, **Then** kết quả và vị trí cuộn giữ nguyên.
5. **Given** tên "Áo sơ mi Đà Lạt", **When** gõ "ao so mi da lat", **Then** tìm thấy.

---

### User Story 3 - Xem đủ thông tin theo ngành (Priority: P2)

**Acceptance Scenarios**:

1. **Given** sofa có số đo, **When** mở trang, **Then** thấy Rộng, Sâu, Cao kèm đơn vị, vật liệu và phòng trước nút mua.
2. **Given** áo có bảng số đo, **Then** bảng chỉ hiện cột có số liệu. Thông tin chưa nhập thì không suy đoán.

### Edge Cases

- Lọc không ra kết quả thì có nút xóa bộ lọc.
- Shop có hàng nghìn sản phẩm thì mỗi trang vẫn chỉ tải một trang dữ liệu.
- SKU trong giỏ ngừng bán thì giỏ báo và chặn thanh toán như trước.
- Giỏ khách chưa đăng nhập được lưu trước bản này vẫn gộp được sau khi đăng nhập.
- Bộ lọc trong địa chỉ không còn hợp lệ, ví dụ đổi sang nhóm khác, thì trang bỏ bộ lọc đó và vẫn hiện hàng.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Danh sách PHẢI tìm, lọc, sắp xếp và chia trang ở máy chủ. Web KHÔNG tải cả danh mục hàng.
- **FR-002**: Bộ lọc PHẢI lấy từ dữ liệu đang bán của shop, chỉ hiện giá trị có hàng thật.
- **FR-003**: Giỏ PHẢI thêm hàng bằng mã SKU. Giỏ, thanh toán và đơn hiện từng lựa chọn kèm tên, ví dụ "Cỡ: M · Màu: Kem".
- **FR-004**: Tìm theo tên PHẢI không phân biệt hoa thường và dấu tiếng Việt.
- **FR-005**: Giá hiện trên thẻ hàng PHẢI là giá thấp nhất trong các SKU khớp bộ lọc, có chữ "Từ" khi có nhiều giá.
- **FR-006**: Mọi lựa chọn và bộ lọc PHẢI dùng được bằng bàn phím và ở 360, 768, 1440 px.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Mua được hàng của cả bốn hồ sơ từ danh sách tới bước thanh toán.
- **SC-002**: Với 5.000 sản phẩm, mở danh sách cần nhiều nhất ba yêu cầu dữ liệu, không phụ thuộc số sản phẩm.

## Assumptions

- Bố cục trang chủ theo ngành và khối do chủ shop chọn thuộc T13d.
- API và bảng dữ liệu theo cỡ được xóa ở T13c, sau khi trang khách không còn dùng.
- Tồn hiển thị là số lớn nhất tại một điểm nhận, như hiện nay.
