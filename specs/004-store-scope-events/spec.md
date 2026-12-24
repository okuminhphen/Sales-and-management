# Feature Specification: Sự kiện và worker biết rõ shop

**Feature Branch**: `feat/store-scope-events`

**Created**: 2026-12-24

**Status**: Implemented

**Input**: Làm T08a, phần đầu của T08. Mỗi sự kiện gửi ra ngoài nêu rõ shop, worker xử lý đúng shop, và sự kiện chưa có
nơi nhận không làm chậm sự kiện khác. Mục [T08a](../../docs/platform/todo.md) của kế hoạch nhiều shop.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Nơi nhận biết sự kiện thuộc shop nào (Priority: P1)

Mây và Nếp cùng đăng sản phẩm. Bộ phận tìm kiếm nhận sự kiện của cả hai và biết từng sự kiện thuộc shop nào mà không phải đoán.

**Why this priority**: T08b dựa vào thông tin này để tách kết quả tìm kiếm và gợi ý. Thiếu nó thì chưa mở được shop thứ hai.

**Independent Test**: Tạo sản phẩm ở hai shop, lấy sự kiện như worker phát sự kiện và đọc shop trong nội dung gửi đi.

**Acceptance Scenarios**:

1. **Given** mỗi shop vừa tạo một sản phẩm, **When** worker lấy sự kiện để phát, **Then** mỗi sự kiện nêu đúng shop của sản phẩm.
2. **Given** một lần phát không thành công, **When** worker phát lại, **Then** mã sự kiện, shop và nội dung không đổi.

---

### User Story 2 - Sự kiện chưa có nơi nhận không làm chậm việc khác (Priority: P1)

Khách đặt đơn liên tục. Sản phẩm vừa sửa vẫn được gửi đi ngay, không phải chờ các sự kiện đơn hàng chưa ai nhận.

**Why this priority**: Hiện mọi sự kiện đơn hàng đều phát lỗi, mỗi sự kiện tới 20 lần, và mỗi lần lỗi làm worker ngắt kết nối rồi chờ 5 giây.
Càng nhiều shop thì càng chậm. Sau 20 lần, sự kiện bị bỏ.

**Independent Test**: Ghi một sự kiện đơn hàng rồi một sự kiện sản phẩm, chạy worker và xem trạng thái từng sự kiện.

**Acceptance Scenarios**:

1. **Given** có sự kiện đơn hàng và sự kiện sản phẩm, **When** worker chạy, **Then** sự kiện sản phẩm được gửi, sự kiện đơn hàng còn nguyên với 0 lần thử.

---

### User Story 3 - Dọn ảnh không xóa nhầm ảnh của shop khác (Priority: P2)

Mây thay ảnh sản phẩm. Worker dọn ảnh cũ của Mây và không đụng tới ảnh Nếp đang dùng.

**Why this priority**: Xóa ảnh ở nhà cung cấp là việc không hoàn tác được.

**Independent Test**: Tạo yêu cầu dọn ở một shop cho một ảnh shop kia đang dùng, và một ảnh không ai dùng.

**Acceptance Scenarios**:

1. **Given** yêu cầu dọn của Mây trỏ tới ảnh Nếp đang dùng, **When** worker chạy, **Then** ảnh còn nguyên và yêu cầu được đóng.
2. **Given** hai shop có yêu cầu dọn ảnh riêng, **When** worker chạy, **Then** mỗi ảnh bị xóa đúng một lần.

### Edge Cases

- Sự kiện hỏng nội dung vẫn bị cách ly như hiện nay, không chặn sự kiện sau.
- Sự kiện sản phẩm khi chưa từng chạy bộ phận tìm kiếm: phát lỗi như hiện nay. Chạy đồng bộ toàn bộ để bù.
- Nơi nhận bản cũ: bỏ qua các trường mới, vẫn chạy.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Mọi sự kiện gửi ra ngoài PHẢI nêu shop và phiên bản định dạng.
- **FR-002**: Shop của sự kiện PHẢI lấy từ bản ghi sự kiện, không suy ra từ nội dung và không mặc định `happyshop`.
- **FR-003**: Phát lại PHẢI giữ nguyên mã sự kiện, shop và nội dung.
- **FR-004**: Worker PHẢI chỉ phát loại sự kiện đã có nơi nhận. Loại khác giữ nguyên trong hàng chờ, không tính lần thử.
- **FR-005**: Dọn ảnh PHẢI kiểm mọi shop trước khi xóa.

### Key Entities

- **Sự kiện**: một thay đổi đã lưu, thuộc một shop, có mã duy nhất trên mọi shop.
- **Yêu cầu dọn ảnh**: việc nội bộ của một shop, không gửi ra ngoài.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% sự kiện phát đi nêu đúng shop, kể cả khi phát lại.
- **SC-002**: Sự kiện đơn hàng gây 0 lần phát lỗi.
- **SC-003**: 0 ảnh đang được một shop sử dụng bị xóa.
- **SC-004**: 100% bài kiểm tra đang có tiếp tục đạt.

## Assumptions

- Sự kiện đã lưu shop từ migration 0008. Không đổi schema.
- Worker hết hạn giữ hàng đã tách và kiểm ở T07c.
- Redis chỉ giữ giới hạn tần suất theo IP và mã OTP theo email. Đây là dữ liệu của nền tảng, không của shop nào, xem [R4](research.md).
- Kiểm shop ở phía nhận, cách ly sự kiện thiếu shop và tách chỉ mục tìm kiếm thuộc T08b. Socket.IO thuộc T08c.
