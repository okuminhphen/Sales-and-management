# Feature Specification: Trang mua hàng theo shop

**Feature Branch**: `feat/store-scope-web`

**Created**: 2026-12-24

**Status**: Implemented

**Input**: Làm T09. Web có địa chỉ riêng cho từng shop, và mọi thứ khách làm trên trang đều thuộc đúng shop đó.
Phần trang mua hàng của mục [T09](../../docs/platform/todo.md). Khu quản trị theo shop là T09c.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Khách mua ở đúng shop của địa chỉ (Priority: P1)

Lan mở địa chỉ của Mây ở một tab và địa chỉ của Nếp ở tab khác. Sản phẩm, giỏ, đơn, thanh toán, chat và trợ lý ở mỗi tab là của shop đó.

**Why this priority**: Máy chủ đã tách dữ liệu theo shop, nhưng khách chưa có cách nào vào shop khác HappyShop.

**Independent Test**: Hai shop có sản phẩm cùng mã. Mở hai địa chỉ, xem hàng, thêm giỏ, đặt đơn và kiểm từng shop.

**Acceptance Scenarios**:

1. **Given** Mây và Nếp cùng mở bán, **When** Lan mở địa chỉ của Mây, **Then** chỉ thấy sản phẩm, banner, điểm nhận và voucher của Mây.
2. **Given** Lan ở trang của Mây, **When** mở một sản phẩm hoặc đơn của Nếp bằng cách sửa số trong địa chỉ, **Then** nhận kết quả như không tồn tại.
3. **Given** Lan trả tiền VNPay cho đơn ở Nếp, **When** cổng thanh toán đưa Lan về, **Then** Lan về trang của Nếp và thấy đúng đơn.
4. **Given** liên kết cũ không có tên shop, **When** Lan mở, **Then** vào đúng trang đó của HappyShop như trước.
5. **Given** trang của Mây đang chờ máy chủ trả lời, **When** Lan chuyển sang Nếp, **Then** câu trả lời của Mây không hiện ở Nếp.

---

### User Story 2 - Một tài khoản dùng ở nhiều shop (Priority: P1)

Lan đã có tài khoản từ HappyShop. Lần đầu mua ở Mây, Lan đăng nhập bằng email và mật khẩu cũ. Giỏ và phiên ở mỗi shop độc lập.

**Why this priority**: Hiện Lan không đăng nhập được ở Mây vì chưa có hồ sơ khách ở đó, còn đăng ký lại thì báo email đã tồn tại.

**Independent Test**: Tài khoản có hồ sơ ở một shop đăng nhập ở shop thứ hai, rồi so hồ sơ, giỏ và phiên ở hai nơi.

**Acceptance Scenarios**:

1. **Given** Lan chưa từng mua ở Mây, **When** đăng nhập ở Mây đúng mật khẩu, **Then** vào được, và Mây có hồ sơ khách mới không kèm số điện thoại, địa chỉ, điểm
   hay lịch sử từ shop khác.
2. **Given** sai mật khẩu, **When** đăng nhập ở Mây, **Then** bị từ chối và không tạo hồ sơ.
3. **Given** Mây đã ngừng hồ sơ của Lan, **When** Lan đăng nhập ở Mây, **Then** bị từ chối và hồ sơ không được mở lại.
4. **Given** Lan đăng nhập ở cả hai shop trong cùng một tab, **When** đăng xuất ở Mây, **Then** phiên ở Nếp vẫn còn.
5. **Given** giỏ của khách chưa đăng nhập ở Mây, **When** mở Nếp trên cùng trình duyệt, **Then** giỏ ở Nếp trống. Đăng nhập ở Nếp không gộp giỏ của Mây.

---

### User Story 3 - Trang mang tên của shop (Priority: P2)

Trang của Mây hiện tên Mây. Không có email, mạng xã hội, câu chuyện hay lời giới thiệu của HappyShop. Trợ lý tự giới thiệu là của Mây.

**Why this priority**: Khách gọi nhầm nơi hỗ trợ hoặc tưởng đang mua ở HappyShop là sai thông tin người bán.

**Independent Test**: Mở mọi trang của một shop khác và tìm chữ HappyShop.

**Acceptance Scenarios**:

1. **Given** trang của Mây, **When** xem đầu trang, chân trang, trang chủ, đăng nhập và tên tab, **Then** thấy tên Mây và không thấy tên hay liên hệ của HappyShop.
2. **Given** trang của Mây, **When** hỏi trợ lý, **Then** lời dẫn cho trợ lý nêu tên Mây.
3. **Given** trang của HappyShop, **When** xem các trang cũ, **Then** không có gì thay đổi.

### Edge Cases

- Tên shop không tồn tại, sai định dạng, shop chưa xuất bản hoặc đang tạm ngưng: cùng một trang "Không tìm thấy cửa hàng". Không chuyển sang HappyShop.
- Không tải được thông tin shop vì mất mạng: báo lỗi kèm nút thử lại, không báo là shop không tồn tại.
- Hai lần đăng nhập đầu tiên cùng lúc ở một shop: chỉ có một hồ sơ.
- Khu quản trị và Studio không nằm dưới địa chỉ của shop.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Shop của trang PHẢI lấy từ địa chỉ. Địa chỉ không có tên shop là của HappyShop.
- **FR-002**: Mọi yêu cầu của trang mua hàng, gồm kết nối chat và trợ lý, PHẢI nêu shop của trang.
- **FR-003**: Máy chủ PHẢI xác định shop trước khi đọc hoặc ghi, và phân giải quyền của khách trong shop đó.
- **FR-004**: Địa chỉ của shop không mở bán PHẢI trả như không tồn tại với mọi yêu cầu.
- **FR-005**: Đổi shop PHẢI bỏ toàn bộ trạng thái và yêu cầu đang chờ của shop cũ.
- **FR-006**: Phiên đăng nhập và giỏ của khách chưa đăng nhập PHẢI tách theo shop trên trình duyệt.
- **FR-007**: Tài khoản khách hợp lệ đăng nhập lần đầu ở một shop PHẢI được tạo hồ sơ khách ở shop đó, không sao chép dữ liệu từ shop khác.
- **FR-008**: Sau khi trả tiền, khách PHẢI về trang của shop bán đơn đó.
- **FR-009**: Trang của shop khác PHẢI dùng tên shop đó và không hiện thông tin liên hệ hay nội dung riêng của HappyShop.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 0 sản phẩm, giỏ, đơn, tin nhắn hoặc phiên của shop này xuất hiện ở shop khác, kể cả khi mở hai tab.
- **SC-002**: 100% liên kết cũ của HappyShop mở đúng trang như trước.
- **SC-003**: Khách có tài khoản mua được ở shop thứ hai mà không phải đăng ký lại.
- **SC-004**: 0 chỗ nhắc tên HappyShop trên trang mua hàng của shop khác.

## Assumptions

- Chưa có nút xuất bản (T14), nên ngoài HappyShop chưa shop thật nào mở được bằng địa chỉ công khai. Phần này kiểm bằng dữ liệu thử.
- Bố cục và nội dung riêng của từng shop thuộc T13 và T14. Tới lúc đó trang chủ của shop khác chỉ có tên shop và danh sách sản phẩm.
- Khách đăng nhập riêng ở từng shop. Đăng nhập một lần cho mọi shop chưa nằm trong phạm vi.
- Xem đơn cũ khi shop bị tạm ngưng thuộc T15, vì chưa có lệnh tạm ngưng.
- Khu quản trị vẫn là của HappyShop cho tới T09c.
