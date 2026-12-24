# Feature Specification: Kết nối realtime trong một shop

**Feature Branch**: `feat/store-scope-realtime`

**Created**: 2026-12-24

**Status**: Implemented

**Input**: Làm T08c. Kết nối realtime gắn với một shop, kiểm quyền theo shop, và bị ngắt khi người dùng mất quyền.
Mục [T08c](../../docs/platform/todo.md) của kế hoạch nhiều shop.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Tin nhắn chỉ tới đúng shop (Priority: P1)

Lan dùng một tài khoản ở cả Mây và Nếp và mở hai tab. Tin nhắn ở Mây chỉ hiện ở tab Mây.

**Why this priority**: Tin nhắn của khách với một shop là dữ liệu riêng của shop đó. Đây là kênh cuối cùng còn chưa tách theo shop.

**Independent Test**: Một tài khoản mở hai kết nối ở hai shop, gửi tin ở từng shop và xem kết nối nào nhận được.

**Acceptance Scenarios**:

1. **Given** Lan mở kết nối ở Mây và ở Nếp, **When** gửi tin ở Mây, **Then** chỉ kết nối ở Mây nhận được.
2. **Given** kết nối ở Mây, **When** xin vào hội thoại hoặc đơn của chính Lan ở Nếp, **Then** bị từ chối như với hội thoại không tồn tại.
3. **Given** kết nối ở Mây, **When** gửi tin vào hội thoại ở Nếp, **Then** bị từ chối và không ghi gì.
4. **Given** tài khoản không có quyền gì ở Nếp, **When** xin kết nối vào Nếp, **Then** bị từ chối ngay.

---

### User Story 2 - Mất quyền thì mất kết nối (Priority: P1)

Chủ shop cho một nhân viên nghỉ việc, hoặc một tài khoản bị khóa. Kết nối đang mở của người đó bị ngắt, không cần chờ họ đóng tab.

**Why this priority**: Hiện quyền chỉ được kiểm lúc vào phòng. Ai đã vào thì nhận tin mãi, kể cả khi phiên đăng nhập đã hết hạn.

**Independent Test**: Mở kết nối, thu hồi quyền trong database, đợi một lượt kiểm và xem kết nối.

**Acceptance Scenarios**:

1. **Given** hồ sơ khách của Lan ở Mây bị ngừng, **When** tới lượt kiểm, **Then** kết nối ở Mây bị ngắt và kết nối ở Nếp vẫn chạy.
2. **Given** tài khoản bị khóa, **When** tới lượt kiểm, **Then** mọi kết nối của tài khoản bị ngắt.
3. **Given** nhân viên nghỉ việc hoặc shop đổi chủ, **When** tới lượt kiểm, **Then** kết nối của người cũ bị ngắt.
4. **Given** phiên đăng nhập hết hạn, **When** tới lượt kiểm, **Then** kết nối bị ngắt.
5. **Given** không đọc được quyền vì database tạm lỗi, **When** tới lượt kiểm, **Then** kết nối được giữ và kiểm lại ở lượt sau.

---

### User Story 3 - Khách không bị bỏ rơi trong im lặng (Priority: P2)

Khung chat của Lan bị máy chủ ngắt. Nếu Lan vẫn có quyền, chat tự nối lại và tải tin bị lỡ. Nếu không, Lan thấy thông báo và nút thử lại.

**Why this priority**: Thư viện realtime không tự nối lại khi máy chủ chủ động ngắt. Không xử lý thì chat trông bình thường nhưng không còn nhận tin.

**Independent Test**: Giả lập máy chủ ngắt, cho nối lại được và không được.

**Acceptance Scenarios**:

1. **Given** quyền vừa đổi nhưng Lan vẫn là khách, **When** bị ngắt, **Then** chat tự nối lại, vào lại phòng và tải tin bị lỡ.
2. **Given** máy chủ từ chối kết nối, **When** Lan mở khung chat, **Then** Lan thấy thông báo và nút thử lại, bản nháp còn nguyên.
3. **Given** phiên đã hết hạn và khung chat đang đóng, **When** bị ngắt, **Then** Lan không bị đăng xuất giữa lúc đang làm việc khác trên trang.

### Edge Cases

- Shop gửi lên sai định dạng: từ chối, không lặng lẽ dùng `happyshop`.
- Một tài khoản mở nhiều tab: quyền chỉ đọc một lần cho mỗi lượt kiểm.
- Lượt kiểm kéo dài hơn khoảng nghỉ: lượt sau không chạy chồng lên.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Mỗi kết nối PHẢI gắn với đúng một shop từ lúc bắt đầu và không đổi được sau đó.
- **FR-002**: Người kết nối PHẢI có quyền trong shop đó. Không có thì từ chối kết nối.
- **FR-003**: Vào phòng, gửi tin và phát tin PHẢI giới hạn trong shop của kết nối.
- **FR-004**: Mọi lệnh trên kết nối PHẢI đọc lại quyền trước khi làm.
- **FR-005**: Hệ thống PHẢI định kỳ kiểm lại quyền của kết nối đang mở và ngắt khi phiên hết hạn hoặc quyền thay đổi.
- **FR-006**: Khi không đọc được quyền, hệ thống PHẢI giữ kết nối, ghi nhật ký và thử lại ở lượt sau. Kết nối mới thì từ chối.
- **FR-007**: Trang web PHẢI tự nối lại khi bị máy chủ ngắt mà vẫn còn quyền, và báo cho khách khi không nối lại được.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 0 tin nhắn tới kết nối của shop khác.
- **SC-002**: Kết nối mất quyền bị ngắt trong khoảng 30 giây.
- **SC-003**: Khách còn quyền nhận lại tin trong vài giây sau khi bị ngắt, không phải tải lại trang và không mất tin.
- **SC-004**: Khách không thấy thay đổi nào khác ở HappyShop. 100% bài kiểm tra đang có tiếp tục đạt.

## Assumptions

- Web chưa có đường dẫn theo shop (T09), nên chưa gửi shop khi kết nối. Kết nối không nêu shop là của `happyshop`, giống API HTTP.
- Nhân viên chưa có phòng chat. Quy tắc ngắt vẫn áp dụng cho họ để dùng được ngay khi bật.
- Chưa có nơi nào phát sự kiện thanh toán. Phòng theo dõi đơn chỉ được tách theo shop, không thêm tính năng.
