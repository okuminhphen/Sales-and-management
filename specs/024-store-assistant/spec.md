# Feature Specification: Trợ lý dựng cửa hàng, phần máy chủ

**Feature Branch**: `feat/store-assistant`

**Created**: 2026-12-25

**Status**: Implemented

**Input**: [T19, T20, T21, T22](../../docs/platform/todo.md), theo [spec sản phẩm của trợ lý](../../docs/platform/specs/store-builder.md). Màn hình chọn phương án và lưu nháp nằm ở T23, T24.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Mô tả rồi có thông tin shop (Priority: P1)

Chủ shop viết "Bán bàn gỗ cho căn hộ nhỏ, chọn giúp tôi". Form tạo shop được điền sẵn giải pháp và tên gợi ý, chủ shop kiểm rồi mới tạo.

**Why this priority**: Đây là bước đầu tiên của người chưa có shop.

**Independent Test**: Mở form tạo shop, gửi mô tả, thấy gợi ý. Chưa có shop nào được tạo.

**Acceptance Scenarios**:

1. **Given** mô tả rõ ngành, **When** gửi, **Then** form được điền giải pháp và tên, chưa ghi shop.
2. **Given** mô tả nhiều nhóm hàng, **When** gửi, **Then** gợi ý cửa hàng tổng hợp, một shop.
3. **Given** mô tả mơ hồ, **When** gửi, **Then** nhận một câu hỏi có lựa chọn.
4. **Given** ngành chưa hỗ trợ, **When** gửi, **Then** được báo rõ, nội dung còn nguyên để sửa.
5. **Given** dịch vụ AI tắt, lỗi hoặc hết hạn mức, **When** gửi, **Then** gợi ý có sẵn trên thiết bị vẫn chạy và ghi rõ là mẫu có sẵn.

---

### User Story 2 - Yêu cầu ba phương án (Priority: P1)

**Acceptance Scenarios**:

1. **Given** shop của tôi, **When** gửi mô tả, **Then** nhận mã phiên và mã lượt ngay, kết quả đến sau.
2. **Given** lượt chạy xong, **When** đọc phiên, **Then** có đúng ba phương án khác bố cục, đúng một bản được gợi ý kèm lý do.
3. **Given** một phương án, **When** yêu cầu sửa và khóa một số phần, **Then** có thêm một phương án con. Bản cha và phần đã khóa giữ nguyên.
4. **Given** mất mạng sau khi gửi, **When** gửi lại cùng khóa, **Then** vẫn một lượt, không trừ thêm hạn mức.
5. **Given** lượt đang chạy, **When** hủy, **Then** kết quả đến muộn bị bỏ.

---

### User Story 3 - Trợ lý không thể vượt quyền (Priority: P1)

**Acceptance Scenarios**:

1. **Given** mô hình trả trường lạ, mã của shop khác, địa chỉ web hoặc lời hứa giảm giá, **When** kiểm, **Then** lượt thất bại có mã lỗi, trang không đổi.
2. **Given** người của shop khác hoặc quản lý chi nhánh, **When** đọc phiên, **Then** nhận 404, không lộ nội dung.
3. **Given** shop bị tạm ngưng hoặc đổi chủ khi lượt đang chạy, **When** kết quả về, **Then** kết quả bị bỏ.

### Edge Cases

- Worker chết giữa chừng: lượt quá hạn tự thành thất bại, không gọi lại mô hình.
- Worker không chạy: lượt xếp hàng quá hạn cũng thành thất bại khi đọc.
- Mô tả có email hoặc số điện thoại: bị che trước khi lưu và gửi đi.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: API và dịch vụ AI PHẢI cùng kiểm một bộ mẫu [store-builder.v1.json](../../contracts/store-builder.v1.json). Trường lạ và sai kiểu bị từ chối ở cả hai phía.
- **FR-002**: Mô hình PHẢI chỉ trả lựa chọn hoặc thay đổi theo loại cho phép. API áp thay đổi, kiểm lại cả trang và phần đã khóa.
- **FR-003**: Tối đa 5 lượt tiếp nhận mỗi tài khoản mỗi giờ, 10 lượt thiết kế mỗi shop trong 24 giờ, một lượt cùng lúc mỗi shop.
- **FR-004**: Một lượt PHẢI xong trong 45 giây, tối đa một lần sửa đầu ra lỗi, tổng tối đa 8.000 token vào và 4.000 token ra.
- **FR-005**: Đường nội bộ của dịch vụ AI PHẢI đòi khóa dịch vụ. Chưa cấu hình khóa thì đường đó đóng.
- **FR-006**: Nội dung phiên PHẢI bị xóa sau 7 ngày, hoặc ngay khi chủ shop bỏ phiên.
- **FR-007**: Nhật ký PHẢI chỉ có mã, thời gian, kết quả và số token, không có mô tả hay cấu hình.

## Success Criteria *(mandatory)*

- **SC-001**: Tắt dịch vụ AI, mọi việc tạo shop, soạn và mở bán vẫn làm được.
- **SC-002**: Mọi mẫu sai trong hợp đồng bị cả hai phía từ chối.
- **SC-003**: Không có lượt nào treo ở trạng thái đang chạy quá hạn chót.

## Assumptions

- Hạn mức và thời gian giữ lấy đúng đề xuất trong spec sản phẩm. Đổi sau khi đo chi phí thật.
- Chưa có kho ảnh, nên phương án không gắn ảnh riêng cho trang.
