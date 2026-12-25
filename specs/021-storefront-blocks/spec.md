# Feature Specification: Trang cửa hàng dựng từ khối

**Feature Branch**: `feat/storefront-blocks`

**Created**: 2026-12-25

**Status**: Implemented

**Input**: [T13d](../../docs/platform/todo.md). Hợp đồng trang phiên bản 2 đã chốt ở [spec 011](../011-storefront-contract/contracts/storefront-config.md) nhưng chưa có màn hình nào dùng.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Khách thấy đúng trang chủ mà shop đã chọn (Priority: P1)

Khách mở shop Mây thấy ảnh lớn, hàng mới về và lối vào từng nhóm, đúng thứ tự, màu và kiểu chữ của Mây.

**Why this priority**: Đang có là một trang giống nhau cho mọi shop.

**Independent Test**: Hai shop có hai cấu hình khác nhau cho ra hai trang chủ khác nhau.

**Acceptance Scenarios**:

1. **Given** trang có hero, hàng mới và nhóm hàng, **When** mở trang chủ, **Then** ba phần hiện đúng thứ tự, tiêu đề hero là tiêu đề chính của trang.
2. **Given** khối tìm theo cỡ, **When** khách chọn M, **Then** sang danh sách đã lọc sẵn cỡ M.
3. **Given** khối ô tìm kiếm, **When** khách gõ "linen" rồi Enter, **Then** sang danh sách với từ khóa đó.
4. **Given** hero kiểu ảnh mà shop chưa chọn ảnh, **When** mở trang chủ, **Then** dùng banner đang bật của shop, không có thì dùng ảnh của sản phẩm mới nhất.

---

### User Story 2 - Danh sách và chi tiết theo kiểu của shop (Priority: P1)

**Acceptance Scenarios**:

1. **Given** kiểu danh sách `rows`, **When** mở danh sách, **Then** mỗi sản phẩm một dòng kèm thông số chính.
2. **Given** shop chỉ khai lọc theo cỡ rồi màu, **When** mở bộ lọc, **Then** cỡ đứng trước màu, không có chất liệu. Giá và còn hàng luôn có.
3. **Given** kiểu chi tiết `specsFirst`, **When** mở sản phẩm, **Then** thông số đứng trước phần mô tả và chọn SKU.

---

### User Story 3 - Trang vẫn dùng được khi thiếu dữ liệu (Priority: P2)

**Acceptance Scenarios**:

1. **Given** khối hàng lấy từ một nhóm đã hết sản phẩm, **When** mở trang chủ, **Then** khối đó không hiện, các khối khác không đổi.
2. **Given** một khối không tải được, **When** mở trang chủ, **Then** chỉ khối đó báo lỗi kèm nút thử lại.

### Edge Cases

- Trang không có hero thì tên shop là tiêu đề chính.
- Web cũ gặp loại khối mới thì bỏ qua khối đó.
- Bản lưu theo phiên bản 1 được đổi sang phiên bản 2 khi đọc.
- Khách mở link lọc theo trường mà shop không khai, kết quả vẫn được lọc và vẫn bỏ lọc được.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: `GET /shops/:slug` PHẢI trả cấu hình phiên bản 2 của bản đang mở, không trả bản nháp.
- **FR-002**: Web PHẢI có đúng một nơi ánh xạ loại khối sang thành phần hiển thị.
- **FR-003**: Màu và kiểu chữ PHẢI đi qua token chung. Mọi cặp chữ và nền đạt tương phản 4,5:1.
- **FR-004**: Giá, tồn và tên hàng PHẢI đọc từ dữ liệu hiện hành, không nằm trong cấu hình.
- **FR-005**: HappyShop giữ trang hiện tại cho tới khi chủ shop xuất bản trang riêng.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Bốn bảng màu đạt tương phản, có test tính trực tiếp từ token.
- **SC-002**: Trang chủ dùng được ở 360, 768 và 1440 px, không cuộn ngang.
- **SC-003**: Mọi khối dùng được bằng bàn phím.

## Assumptions

- Khối `compare` làm ở T17 cùng dữ liệu điện tử, `pickup` ở T16 cùng nội thất.
- Chưa có kho ảnh cho trang, nên `imageAssetId` chưa hiện ảnh nào. Shop đổi ảnh lớn bằng banner.
- Lưu và xuất bản phiên bản 2 thuộc T14 và T15.
