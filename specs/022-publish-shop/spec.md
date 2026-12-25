# Feature Specification: Soạn trang và mở bán

**Feature Branch**: `feat/publish-shop`

**Created**: 2026-12-25

**Status**: Implemented

**Input**: [T14 và T15](../../docs/platform/todo.md). Khách đã xem được trang dựng từ khối ([spec 021](../021-storefront-blocks/spec.md)), nhưng chủ shop chưa có cách tự mở bán.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Mở bán khi đã đủ điều kiện (Priority: P1)

Chủ shop Mây bấm **Mở bán**. Nếu còn thiếu, màn hình nói rõ thiếu gì và dẫn tới chỗ sửa. Khi đủ, shop có địa chỉ công khai ngay.

**Why this priority**: Không có bước này thì shop mới không bán được.

**Independent Test**: Tạo shop, thêm chi nhánh nhận hàng và một món còn hàng, mở bán, rồi mở địa chỉ công khai bằng trình duyệt chưa đăng nhập.

**Acceptance Scenarios**:

1. **Given** shop chưa có hàng, **When** mở màn hình soạn trang, **Then** thấy hai việc còn thiếu là điểm nhận và hàng còn tồn, mỗi việc có liên kết.
2. **Given** shop đủ điều kiện, **When** xác nhận mở bán, **Then** `/s/{slug}` mở được, không cần đăng nhập và không cần triển khai mới.
3. **Given** cùng một món chỉ còn hàng ở chi nhánh tắt nhận hàng, **When** kiểm điều kiện, **Then** món đó không được tính.

---

### User Story 2 - Sửa trang mà khách chưa thấy (Priority: P1)

**Acceptance Scenarios**:

1. **Given** trang đang mở là R1, **When** lưu nháp R2, **Then** khách vẫn thấy R1 cho tới khi mở bán R2.
2. **Given** hai tab cùng sửa, **When** cả hai lưu hoặc mở bán, **Then** chỉ một tab thành công. Tab kia được báo và không mất nội dung đang sửa.
3. **Given** nội dung chưa lưu, **When** tải lại trang hoặc phải đăng nhập lại, **Then** nội dung còn nguyên.
4. **Given** đang sửa, **When** nhìn phần xem trước, **Then** thấy trang thật với hàng thật của shop ở khổ máy tính và điện thoại, có nhãn xem thử và không mua được.

---

### User Story 3 - Quay lại bản cũ (Priority: P2)

**Acceptance Scenarios**:

1. **Given** R2 đang mở, **When** khôi phục R1, **Then** R1 được chép thành nháp R3, khách vẫn thấy R2. Giá, tồn, giỏ và đơn không đổi.
2. **Given** bản cũ trỏ tới một nhóm hàng đã xóa, **When** khôi phục, **Then** nháp được tạo, danh sách việc cần làm chỉ đúng khối phải sửa.

---

### User Story 4 - Đóng cửa hàng (Priority: P2)

**Acceptance Scenarios**:

1. **Given** shop đang mở, **When** chủ shop ngừng bán, **Then** mọi trang và lệnh mua dưới địa chỉ công khai trả như không tồn tại. Nháp, lịch sử, đơn và khu quản trị còn nguyên.
2. **Given** shop bị nền tảng tạm ngưng, **When** chủ shop sửa hoặc mở bán, **Then** bị từ chối kèm lý do. Shop khác không ảnh hưởng. Thanh toán đang chờ vẫn được đối soát.
3. **Given** shop được khôi phục sau tạm ngưng, **When** khách mở địa chỉ, **Then** vẫn chưa mở cho tới khi chủ shop mở bán lại.

### Edge Cases

- Gửi lại lệnh mở bán do mất mạng: trả đúng kết quả lần đầu, không tạo sự kiện thứ hai.
- Hàng hết sau khi mở bán: trang không tự đóng.
- Nháp phiên bản 1 đã lưu: đổi sang phiên bản 2 khi đọc, bản lưu cũ giữ nguyên.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Mỗi lần lưu PHẢI tạo bản mới. Bản đã lưu không bao giờ bị sửa.
- **FR-002**: Mã nhóm hàng và sản phẩm trong trang PHẢI thuộc shop đó, kiểm ở máy chủ.
- **FR-003**: Mở bán PHẢI kiểm lại điều kiện trong cùng transaction với việc đổi trang đang mở, ghi nhật ký lệnh và sự kiện.
- **FR-004**: Chỉ chủ shop PHẢI được soạn, mở bán, ngừng bán và khôi phục.
- **FR-005**: Tạm ngưng và khôi phục shop PHẢI có lý do và nhật ký.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Mở được shop mới từ con số không mà không dùng AI, không triển khai mới, ở cả bốn giải pháp.
- **SC-002**: Hai lệnh mở bán đồng thời với phiên bản khác nhau luôn cho đúng một lệnh thắng.
- **SC-003**: Sau khi ngừng bán, lượt gọi kế tiếp đã bị chặn.

## Assumptions

- HappyShop giữ trang riêng đã thiết kế, nên API từ chối mở bán trang dựng sẵn cho shop này.
- Quản trị nền tảng là vai trò `SUPER_ADMIN` đang có. Tạm ngưng chỉ có API, chưa có màn hình.
- Chưa có kho ảnh của trang. Cấu hình có `imageAssetId` bị từ chối, ảnh lớn lấy từ banner.
- Khách đọc đơn cũ của shop đã đóng thuộc T25, cùng lúc với `GET /me/orders`.
