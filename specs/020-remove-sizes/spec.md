# Feature Specification: Bỏ dữ liệu và API theo cỡ

**Feature Branch**: `feat/remove-sizes`

**Created**: 2026-12-25

**Status**: Implemented

**Input**: [T13c](../../docs/platform/todo.md). Khu quản trị và trang khách đã chuyển sang SKU từ [spec 018](../018-product-form/spec.md) và [spec 019](../019-shop-by-sku/spec.md).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Nhân viên kho nhận ra đúng SKU (Priority: P1)

Tồn kho, yêu cầu nhập hàng và phiếu chuyển hiện đủ lựa chọn của SKU, ví dụ "Dung lượng: 256 GB · Màu: Đen".

**Why this priority**: Ba màn hình này còn gọi mọi lựa chọn là "kích thước", nên shop điện tử và nội thất đọc sai cột.

**Independent Test**: Một điện thoại hai dung lượng đi từ tồn kho, qua yêu cầu nhập hàng, tới phiếu chuyển.

**Acceptance Scenarios**:

1. **Given** điện thoại 128 GB và 256 GB có giá khác nhau, **When** mở tồn kho, **Then** mỗi dòng ghi đúng lựa chọn và đúng giá của SKU.
2. **Given** bàn một phiên bản, **When** xem phiếu chuyển, **Then** không có dòng lựa chọn trống.

---

### User Story 2 - Một cách duy nhất để ghi và đọc sản phẩm (Priority: P1)

**Acceptance Scenarios**:

1. **Given** API cũ `/size/*`, `/product/create`, `/product/read`, **When** gọi, **Then** nhận 404.
2. **Given** shop đang có áo theo cỡ từ trước, **When** chạy migration, **Then** cỡ của áo, tồn và đơn cũ giữ nguyên.

### Edge Cases

- Một SKU còn `size_id` nhưng chưa có lựa chọn thì migration dừng và không đổi gì.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Hệ thống PHẢI bỏ bảng `sizes`, cột `product_variants.size_id`, màn hình Kích thước và mọi API sản phẩm theo cỡ.
- **FR-002**: Tồn kho, yêu cầu nhập hàng và phiếu chuyển PHẢI trả `choices` của SKU.
- **FR-003**: Migration PHẢI dừng trước khi xóa nếu còn SKU chỉ có cỡ mà chưa có lựa chọn.
- **FR-004**: Mỗi quy tắc đang được test cũ bảo vệ PHẢI còn test ở API mới, hoặc bị bỏ cùng tính năng.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Không còn mã nguồn nào ngoài migration cũ đọc hoặc ghi `sizes`.
- **SC-002**: Đơn, giỏ, tồn và phiếu có trước migration đọc ra như cũ.

## Assumptions

- Chưa có máy chủ chạy thật, nên API cũ được bỏ thẳng, không qua giai đoạn báo trước.
- Ảnh sản phẩm vẫn dùng `/product/:productId/images`. Tồn công khai vẫn dùng `/product/:productId/availability`.
