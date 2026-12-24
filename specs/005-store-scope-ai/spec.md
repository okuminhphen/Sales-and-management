# Feature Specification: AI chỉ dùng dữ liệu của một shop

**Feature Branch**: `feat/store-scope-ai`

**Created**: 2026-12-24

**Status**: Implemented

**Input**: Làm T08b. Chat, gợi ý và tìm kiếm của AI chỉ dùng sản phẩm và hành vi của một shop. Sự kiện hỏng không làm nghẽn
bộ lập chỉ mục. Mục [T08b](../../docs/platform/todo.md) của kế hoạch nhiều shop.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Trợ lý chỉ giới thiệu hàng của shop đang xem (Priority: P1)

Khách đang xem Mây hỏi "có áo thun không". Trợ lý chỉ đưa ra áo của Mây, dù Nếp có áo giống hơn.

**Why this priority**: Giới thiệu hàng của shop khác là sai với khách và lộ hàng hóa giữa hai shop. Đây là điều kiện để shop thứ hai được đăng sản phẩm.

**Independent Test**: Hai shop có sản phẩm giống nhau. Hỏi trợ lý và xem gợi ý tương tự ở từng shop.

**Acceptance Scenarios**:

1. **Given** hai shop cùng bán áo thun, **When** khách hỏi ở Mây, **Then** trợ lý chỉ nhận và chỉ trả về sản phẩm của Mây.
2. **Given** một sản phẩm của Nếp, **When** xin gợi ý tương tự cho nó ở Mây, **Then** kết quả là không tìm thấy, giống sản phẩm không tồn tại.
3. **Given** Nếp có hàng trăm sản phẩm khớp câu hỏi hơn, **When** khách hỏi ở Mây, **Then** sản phẩm phù hợp của Mây vẫn được tìm thấy.
4. **Given** một lời gọi không nêu shop, **When** AI nhận được, **Then** lời gọi bị từ chối, không mặc định shop nào.

---

### User Story 2 - Gợi ý cá nhân chỉ dựa trên hành vi ở shop đó (Priority: P1)

Lan mua ở cả hai shop bằng một tài khoản. Gợi ý ở Mây chỉ dựa trên những gì Lan xem, thích, bỏ giỏ và mua ở Mây.

**Why this priority**: Hành vi của khách ở một shop là dữ liệu riêng của shop đó.

**Independent Test**: Một tài khoản có hành vi ở hai shop, đọc tín hiệu ở từng shop.

**Acceptance Scenarios**:

1. **Given** Lan thích một sản phẩm ở mỗi shop, **When** lấy gợi ý ở Mây, **Then** chỉ tín hiệu ở Mây được dùng.

---

### User Story 3 - Chỉ mục luôn theo đúng sản phẩm đang bán (Priority: P1)

Chủ shop sửa, ẩn hoặc xóa sản phẩm. Chỉ mục tìm kiếm theo kịp, kể cả khi thông báo tới trùng, tới muộn hoặc bị hỏng.

**Why this priority**: Hiện một thông báo hỏng bị trả lại hàng đợi và lặp mãi, chiếm chỗ của thông báo khác.

**Independent Test**: Gửi thông báo đúng, trùng, sai thứ tự, thiếu shop và hỏng, rồi xem chỉ mục và hàng cách ly.

**Acceptance Scenarios**:

1. **Given** thông báo xóa cũ tới sau khi sản phẩm đã bán lại, **When** xử lý, **Then** sản phẩm vẫn còn trong chỉ mục.
2. **Given** sản phẩm vừa bị ẩn, **When** xử lý thông báo cập nhật, **Then** sản phẩm rời khỏi chỉ mục.
3. **Given** thông báo thiếu shop hoặc hỏng, **When** xử lý, **Then** nó vào hàng cách ly đúng một lần và thông báo sau vẫn chạy.
4. **Given** thông báo ghi Mây nhưng sản phẩm thuộc Nếp, **When** xử lý, **Then** chỉ mục của Nếp không đổi.
5. **Given** database hoặc nhà cung cấp AI tạm lỗi, **When** xử lý, **Then** thông báo được thử lại sau một khoảng chờ và không bị mất.

### Edge Cases

- Chỉ mục có từ trước thay đổi này không ghi shop. Dữ liệu đó không được trả về cho shop nào cho tới khi đồng bộ lại. Tìm theo từ khóa vẫn chạy.
- Shop chưa có sản phẩm: gợi ý rỗng, trợ lý vẫn trả lời.
- Không xác định được shop ở phía API: báo tạm ngưng, không gọi AI.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Mọi lời gọi chat và gợi ý tới AI PHẢI nêu shop. Thiếu hoặc sai định dạng thì từ chối.
- **FR-002**: Danh sách sản phẩm, xếp hạng theo từ khóa, tìm theo ngữ nghĩa và hành vi khách PHẢI giới hạn trong shop đó.
- **FR-003**: Giới hạn shop PHẢI áp dụng ngay trong lúc tìm, không lọc sau khi đã lấy đủ số kết quả.
- **FR-004**: Shop PHẢI do máy chủ xác định. Trình duyệt không gửi được shop cho AI.
- **FR-005**: Mỗi mục trong chỉ mục PHẢI ghi shop. Mục không ghi shop không được trả về và không được gán cho `happyshop`.
- **FR-006**: Khi nhận thông báo, bộ lập chỉ mục PHẢI đọc lại sản phẩm trong đúng shop và làm theo trạng thái đọc được.
- **FR-007**: Thông báo hỏng, thiếu shop hoặc sai phiên bản PHẢI vào hàng cách ly và không bị thử lại.
- **FR-008**: Lỗi tạm thời PHẢI được thử lại sau khoảng chờ.
- **FR-009**: Đồng bộ toàn bộ PHẢI chạy qua mọi shop và ghi đúng shop cho từng sản phẩm.

### Key Entities

- **Mục chỉ mục**: đại diện của một sản phẩm để tìm theo ngữ nghĩa, thuộc một shop. Dựng lại được từ database.
- **Hàng cách ly**: nơi giữ thông báo không xử lý được để người vận hành xem.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 0 sản phẩm hoặc hành vi của shop khác xuất hiện trong chat, gợi ý và dữ liệu gửi cho mô hình AI.
- **SC-002**: 100% thông báo hỏng rời hàng đợi chính sau đúng một lần xử lý.
- **SC-003**: Xử lý lại hoặc đảo thứ tự thông báo cho cùng một kết quả chỉ mục.
- **SC-004**: Khách không thấy thay đổi nào ở HappyShop. 100% bài kiểm tra đang có tiếp tục đạt.

## Assumptions

- Web chưa có đường dẫn theo shop (T09), nên chat và gợi ý công khai tiếp tục là của `happyshop`. Gợi ý cá nhân theo shop của phiên.
- Mã sản phẩm duy nhất trên mọi shop.
- Tên HappyShop trong lời dẫn của trợ lý được thay bằng tên shop khi web có trang cho từng shop.
- AI service vẫn chỉ nằm trong mạng riêng. Xác thực giữa hai dịch vụ là việc riêng.
