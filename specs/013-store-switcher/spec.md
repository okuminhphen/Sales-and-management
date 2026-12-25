# Feature Specification: Chọn, chuyển và tạo shop trên web

**Feature Branch**: `feat/store-switcher`

**Created**: 2026-12-25

**Status**: Implemented

**Input**: [T11](../../docs/platform/todo.md): thẻ ngành, slug và chuyển shop. Thử lỗi trùng slug và tiếp tục sau đăng nhập.
Theo phần giao diện của [store-access](../../docs/platform/specs/store-access.md).

Từ [T10](../012-store-create/spec.md), Cửa hàng của tôi đã liệt kê mọi shop kèm vai trò. Nhưng mở shop nào cũng phải đăng nhập lại, đang ở trong một shop thì không có
đường sang shop khác, và phiên hết giữa chừng thì mất nội dung đang nhập.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Chuyển shop bằng một lần đăng nhập (Priority: P1)

An là chủ shop Mây và là nhân viên bán hàng của Nếp. An đăng nhập một lần, mở Mây, bấm Đổi cửa hàng rồi mở Nếp. Đầu trang luôn cho biết An đang ở shop nào.

**Why this priority**: Người có nhiều shop làm việc này nhiều lần mỗi ngày. Không thấy rõ đang ở shop nào thì dễ sửa nhầm shop.

**Independent Test**: Một tài khoản có hai vai trò ở hai shop. Mở từng shop từ danh sách, thu hồi một quyền rồi mở lại.

**Acceptance Scenarios**:

1. **Given** An đã đăng nhập và đang ở danh sách, **When** bấm Quản lý bán hàng của Mây, **Then** vào thẳng khu quản trị của Mây với vai trò chủ shop, không hỏi lại mật khẩu.
2. **Given** An đang ở khu quản trị của Mây, **When** bấm Đổi cửa hàng, **Then** về danh sách và mở được Nếp với vai trò nhân viên bán hàng.
3. **Given** An đang ở bất kỳ màn hình quản trị nào, **When** nhìn đầu trang, **Then** thấy tên và địa chỉ của shop đang mở.
4. **Given** An mở Mây và Nếp ở hai tab, **When** làm việc ở một tab, **Then** tab kia vẫn ở đúng shop và đúng vai trò của nó.
5. **Given** Nếp vừa thu hồi quyền của An, **When** An bấm Quản lý bán hàng của Nếp, **Then** An vẫn ở danh sách, thấy báo không còn quyền, Nếp biến khỏi danh sách và phiên
   của An không mất.
6. **Given** An đã mở Mây và Nếp từ danh sách trên máy dùng chung, **When** đăng xuất ở một nơi bất kỳ, **Then** danh sách và mọi shop đã mở bằng lần đăng nhập đó đều
   đóng trong tab. Shop An đăng nhập riêng vẫn còn.
7. **Given** chủ HappyShop do người vận hành gán bằng lệnh, **When** đăng nhập ở trang khách, **Then** vào được danh sách như mọi tài khoản đã đăng ký.

---

### User Story 2 - Tạo shop từ thẻ ngành (Priority: P1)

Hà chọn thẻ Cửa hàng tổng hợp vì thấy đúng nhóm hàng mình bán, đặt tên Góc Phố. Địa chỉ `goc-pho` đã có người dùng. Hà chỉ sửa địa chỉ rồi tạo tiếp.

**Why this priority**: Đây là bước đầu tiên của mọi chủ shop. Lỗi không rõ ở ô nào hoặc mất nội dung đã nhập là lúc dễ bỏ cuộc.

**Independent Test**: Tạo shop ở cả bốn thẻ. Gửi địa chỉ đã có chủ, địa chỉ dành riêng, tên quá ngắn và form trống.

**Acceptance Scenarios**:

1. **Given** Hà chưa chọn giải pháp, **When** xem form, **Then** mỗi giải pháp là một thẻ có tên và các nhóm hàng của nó, chọn được bằng chuột và bàn phím.
2. **Given** địa chỉ đã có chủ, **When** bấm tạo, **Then** lỗi hiện ngay tại ô địa chỉ, con trỏ vào ô đó, tên và giải pháp giữ nguyên.
3. **Given** ô địa chỉ đang báo lỗi, **When** Hà sửa địa chỉ, **Then** lỗi biến mất và tạo lại được ngay.
4. **Given** form còn thiếu hoặc sai, **When** bấm tạo, **Then** từng ô sai có lời nhắc tiếng Việt và chưa gửi gì đi.
5. **Given** tài khoản chưa có shop nào, **When** mở danh sách, **Then** thấy lời nhắn chưa có cửa hàng và form tạo ngay bên dưới.
6. **Given** Hà mô tả shop cho trợ lý, **When** trợ lý gợi ý xong, **Then** thẻ giải pháp được chọn sẵn và Hà vẫn xác nhận ở cùng form này.

---

### User Story 3 - Tiếp tục sau khi đăng nhập (Priority: P2)

Hà điền gần xong thì phiên hết hạn. Hà đăng nhập lại và thấy form như cũ. An mở liên kết tới màn hình Đơn hàng, đăng nhập xong thì vào đúng Đơn hàng.

**Why this priority**: Phiên chỉ dài 15 phút nên chuyện này xảy ra thường xuyên. Làm lại từ đầu thì khó chịu nhưng không mất dữ liệu đã lưu.

**Independent Test**: Cho phiên hết hạn lúc gửi form, đăng nhập lại bằng cùng tài khoản rồi bằng tài khoản khác. Mở liên kết sâu của khu quản trị khi chưa đăng nhập.

**Acceptance Scenarios**:

1. **Given** Hà chưa đăng nhập, **When** mở danh sách cửa hàng, **Then** được mời đăng nhập và quay lại đúng danh sách.
2. **Given** phiên hết hạn lúc bấm tạo, **When** Hà đăng nhập lại, **Then** tên, địa chỉ và giải pháp còn nguyên và tạo được ngay.
3. **Given** Hà bỏ dở form, **When** một tài khoản khác đăng nhập trên cùng tab, **Then** người đó không thấy nội dung của Hà.
4. **Given** lệnh tạo đã thành công nhưng Hà không nhận được câu trả lời, **When** tải lại trang rồi gửi lại đúng nội dung cũ, **Then** vào shop đã tạo, không báo trùng địa chỉ.
5. **Given** An chưa đăng nhập ở khu quản trị, **When** mở liên kết tới Đơn hàng rồi đăng nhập, **Then** vào đúng Đơn hàng.
6. **Given** An đang làm việc, **When** phiên hết hạn hoặc quyền bị thu hồi, **Then** trang đăng nhập nói rõ lý do, và có đường về danh sách cửa hàng.

### Edge Cases

- Địa chỉ quản trị sai số hoặc shop không tồn tại: báo không tìm thấy kèm đường về danh sách. Không tự mở shop khác.
- Bản nháp của shop không thuộc tài khoản: báo không có trong tài khoản, không phân biệt với shop không tồn tại.
- Mất mạng khi mở shop: báo lỗi tại danh sách, bấm lại được.
- Danh sách mở sẵn từ lâu: quay lại trang thì danh sách được đọc lại, nội dung form không đổi.
- Mở liên kết trong tab mới bằng Ctrl hoặc chuột giữa: tab mới hỏi đăng nhập như một liên kết trực tiếp.
- Quản trị hệ thống không có danh sách cửa hàng nên không thấy Đổi cửa hàng.
- Tên shop dài trên điện thoại: rút gọn, không đẩy vỡ đầu trang.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Mở shop từ danh sách PHẢI dùng lại phiên đang có. Máy chủ PHẢI xác nhận quyền ở đúng shop đó trước khi web chuyển trang.
- **FR-002**: Dùng lại phiên KHÔNG được kéo dài thời hạn của phiên hoặc tạo phiên mới.
- **FR-003**: Một shop từ chối KHÔNG được làm mất phiên ở danh sách hoặc ở shop khác.
- **FR-004**: Mọi màn hình quản trị PHẢI hiện tên và địa chỉ của shop đang mở, và có đường về danh sách khi tài khoản có danh sách.
- **FR-005**: Địa chỉ sai hoặc không có quyền KHÔNG được dẫn tới một shop khác.
- **FR-006**: Trang danh sách PHẢI có trạng thái đang tải, chưa có shop, mất quyền và lỗi kèm nút thử lại.
- **FR-007**: Giải pháp PHẢI chọn bằng thẻ, lấy tên và nhóm hàng từ máy chủ.
- **FR-008**: Lỗi của ô nào PHẢI hiện tại ô đó, được trình đọc màn hình đọc, và giữ nguyên mọi nội dung đã nhập.
- **FR-009**: Nội dung form chưa gửi xong PHẢI còn sau khi đăng nhập lại hoặc tải lại trang, chỉ cho đúng tài khoản đã nhập và chỉ trong tab đó.
- **FR-010**: Gửi lại cùng nội dung sau khi tải lại trang PHẢI dùng cùng khóa chống trùng.
- **FR-011**: Câu mô tả gửi cho trợ lý KHÔNG được lưu lại, như trước.
- **FR-012**: Đăng nhập khu quản trị xong PHẢI về màn hình người dùng đã mở. Chỉ nhận đường dẫn trong khu quản trị của chính shop đó.
- **FR-013**: Chủ HappyShop do lệnh vận hành gán PHẢI đăng nhập được ở trang khách như tài khoản đã đăng ký.
- **FR-014**: Người dùng chủ động đăng xuất thì mọi nơi đã mở bằng cùng lần đăng nhập trong tab đó PHẢI đóng theo. Một shop từ chối thì chỉ shop đó đóng (FR-003).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Chuyển giữa hai shop cần 0 lần nhập mật khẩu khi phiên còn hạn.
- **SC-002**: 0 trường hợp mở nhầm shop khi địa chỉ sai, quyền bị thu hồi hoặc máy chủ trả về shop khác.
- **SC-003**: 100% lỗi của form tạo shop chỉ đúng ô cần sửa và không làm mất nội dung ở ô khác.
- **SC-004**: Hết phiên lúc tạo shop chỉ tốn thêm một lần đăng nhập.
- **SC-005**: 0 lần nội dung của tài khoản này hiện cho tài khoản khác.

## Assumptions

- Vào khu quản trị bằng liên kết trực tiếp vẫn đăng nhập tại trang của shop đó, theo [008](../008-store-scope-admin/spec.md).
- Các lần đăng nhập riêng vẫn tách nhau: đăng xuất ở một shop không đụng tới shop đã đăng nhập bằng mật khẩu ở lần khác.
- Studio còn tắt mặc định bằng cờ. Khi tắt thì không có liên kết nào dẫn tới danh sách.
- Nội dung đang sửa trong trang nháp chưa được giữ khi hết phiên. Việc này đi cùng lưu bản nháp phiên bản 2 ở T14.
- Không gợi ý địa chỉ thay thế khi trùng. Đổi địa chỉ sau khi tạo chưa có.
