# Feature Specification: Đánh giá, yêu thích, hội thoại và thông báo tách theo từng shop

**Feature Branch**: `feat/store-scope-engagement`

**Created**: 2026-12-23

**Status**: Implemented

**Input**: Làm T07e, phần cuối của T07. Đánh giá, yêu thích, lượt xem, hội thoại, tin nhắn và thông báo chỉ đọc và ghi
trong một shop. Mục [T07e](../../docs/platform/todo.md) của kế hoạch nhiều shop.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Thông báo và hội thoại không lẫn giữa hai shop (Priority: P1)

Lan dùng một tài khoản để mua ở shop Mây và shop Nếp. Khi ở Mây, Lan chỉ thấy thông báo và hội thoại với Mây.

**Why this priority**: Thông báo đang lọc theo tài khoản, nên tài khoản có mặt ở hai shop sẽ thấy lẫn. Nội dung chat là dữ liệu riêng tư.

**Independent Test**: Một tài khoản nhận thông báo và chat ở hai shop, so danh sách từng bên.

**Acceptance Scenarios**:

1. **Given** Lan có thông báo ở cả hai shop, **When** Lan xem danh sách và số chưa đọc ở Mây, **Then** chỉ tính thông báo của Mây.
2. **Given** thông báo của Nếp, **When** đánh dấu đã đọc trong phạm vi Mây, **Then** kết quả như thông báo không tồn tại.
3. **Given** Lan mở chat ở cả hai shop, **When** gửi tin và xin gặp nhân viên với cùng khóa yêu cầu, **Then** mỗi shop có hội thoại, tin nhắn và lịch sử riêng. Gửi lại không tạo thêm.
4. **Given** hội thoại của Nếp, **When** đọc, gửi tin hoặc xin gặp nhân viên trong phạm vi Mây, **Then** kết quả như hội thoại không tồn tại.

---

### User Story 2 - Đánh giá thuộc shop bán sản phẩm (Priority: P1)

Người xem một sản phẩm chỉ thấy đánh giá của shop đang xem. Lan chỉ đánh giá được sản phẩm của shop mình đang mua.

**Why this priority**: Đánh giá là nội dung công khai, ảnh hưởng uy tín từng shop.

**Independent Test**: Lan đánh giá một sản phẩm ở mỗi shop rồi thử chéo.

**Acceptance Scenarios**:

1. **Given** mỗi shop có một sản phẩm, **When** Lan đánh giá cả hai, **Then** mỗi đánh giá nằm ở đúng shop và danh sách công khai của shop kia trống.
2. **Given** sản phẩm của Nếp, **When** đánh giá trong phạm vi Mây, **Then** báo không có sản phẩm.
3. **Given** đánh giá của Lan ở Nếp, **When** xem, sửa hoặc xóa trong phạm vi Mây, **Then** kết quả như đánh giá không tồn tại.

---

### User Story 3 - Yêu thích và lượt xem tính riêng (Priority: P2)

Lượt xem và yêu thích ở Mây không làm thay đổi danh sách hay số đếm ở Nếp.

**Why this priority**: Đây là đầu vào của gợi ý sản phẩm. Lẫn dữ liệu làm sai gợi ý và lộ sở thích của khách.

**Independent Test**: Xem và thích ở cả hai shop rồi so danh sách và số đếm.

**Acceptance Scenarios**:

1. **Given** Lan đã thích một sản phẩm ở mỗi shop, **When** xem danh sách ở Mây, **Then** chỉ có sản phẩm của Mây.
2. **Given** sản phẩm của Nếp, **When** ghi lượt xem, thích, bỏ thích hoặc hỏi trạng thái trong phạm vi Mây, **Then** báo không có sản phẩm và không ghi gì.

### Edge Cases

- Đánh giá công khai không nêu shop. Phục vụ `happyshop`; sản phẩm của shop khác trả danh sách trống như hiện nay với mã không tồn tại.
- Không tra được shop của đường dẫn công khai. Trả lỗi dịch vụ, không trả dữ liệu của mọi shop.
- Sản phẩm đã ẩn. Khách vẫn bỏ thích được, như hiện nay.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Danh sách, số chưa đọc và đánh dấu đã đọc của thông báo PHẢI chỉ tính trong shop được hỏi.
- **FR-002**: Mở hội thoại, đọc, gửi tin và xin gặp nhân viên PHẢI chỉ áp dụng cho hội thoại của shop.
- **FR-003**: Đánh giá, sửa, xóa và danh sách công khai PHẢI chỉ áp dụng cho sản phẩm và đánh giá của shop.
- **FR-004**: Lượt xem, yêu thích và danh sách yêu thích PHẢI chỉ áp dụng cho sản phẩm của shop.
- **FR-005**: Đánh giá, số đếm, sự kiện hành vi, hội thoại, tin nhắn và lịch sử mới PHẢI ghi rõ shop.
- **FR-006**: Bản ghi của shop khác PHẢI cho cùng kết quả với bản ghi không tồn tại.
- **FR-007**: Địa chỉ web và định dạng trả lời hiện có PHẢI giữ nguyên.

### Key Entities

- **Thông báo**: gửi cho một tài khoản, thuộc một shop.
- **Hội thoại, tin nhắn và lịch sử**: thuộc một khách của shop.
- **Đánh giá**: một khách viết cho một sản phẩm, cùng shop.
- **Số đếm và sự kiện hành vi**: lượt xem và yêu thích của một khách với một sản phẩm, cùng shop.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% lệnh trên khi nhận mã của shop khác để lại 0 thay đổi ở cả hai shop.
- **SC-002**: Một tài khoản ở hai shop thấy 0 thông báo, hội thoại, đánh giá hay yêu thích của shop kia.
- **SC-003**: 100% bài kiểm tra đang có tiếp tục đạt.
- **SC-004**: Bỏ thử từng điều kiện lọc và từng chỗ ghi shop, mỗi chỗ đều bị phát hiện hoặc có lý do trong [research](research.md).

## Assumptions

- Dữ liệu và khóa ngoại theo shop đã có từ migration 0008. Không đổi schema.
- "Thống kê" trong T07e là số lượt xem và yêu thích. Dự án chưa có báo cáo doanh thu.
- Socket.IO, Redis, worker và AI service thuộc T08. Tin gửi qua Socket.IO dùng chung service nên cũng được lọc.
- Chưa có nơi nào tạo thông báo hoặc cho nhân viên trả lời hội thoại. Phần này chỉ tách những gì đã có.
