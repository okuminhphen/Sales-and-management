# Feature Specification: Khách hàng và đơn hàng tách theo từng shop

**Feature Branch**: `feat/store-scope-orders`

**Created**: 2026-12-22

**Status**: Implemented

**Input**: "Bắt đầu T07c". Khách hàng, giỏ, voucher, đơn, giữ hàng cho đơn và worker hết hạn giữ hàng chỉ đọc và ghi trong một shop.
Mục [T07c](../../docs/platform/todo.md) của kế hoạch nhiều shop.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Mua hàng trong đúng một shop (Priority: P1)

Lan mua ở cả shop Mây và shop Nếp bằng một tài khoản. Hai shop dùng trùng mã voucher và trùng mã hàng.
Giỏ, ưu đãi, giá, tồn và đơn ở Mây không lẫn với Nếp.

**Why this priority**: Sai ở đây là bán nhầm hàng hoặc tính nhầm tiền của chủ shop khác.

**Independent Test**: Tạo hai shop có cùng mã voucher, cùng mã hàng và cùng khóa đặt hàng, đặt đơn ở cả hai rồi so từng bên.

**Acceptance Scenarios**:

1. **Given** Lan có hồ sơ mua hàng ở hai shop, **When** thêm hàng vào giỏ ở Mây, **Then** giỏ ở Nếp không đổi.
2. **Given** một sản phẩm của Nếp, **When** Lan thêm nó vào giỏ hoặc đặt mua ở Mây, **Then** hệ thống trả lời như sản phẩm không tồn tại và không lộ giá.
3. **Given** hai shop cùng có voucher `SALE10` với mức giảm khác nhau, **When** Lan đặt ở mỗi shop, **Then** mỗi đơn dùng mức giảm và trừ lượt của voucher shop đó.
4. **Given** một khóa đặt hàng đã dùng ở Mây, **When** cùng khóa được gửi ở Nếp, **Then** Nếp tạo đơn của mình. Gửi lại ở Mây trả về đơn cũ của Mây.
5. **Given** điểm nhận của Nếp, **When** Lan đặt ở Mây và chọn điểm nhận đó, **Then** đơn bị từ chối, tồn và voucher hai bên giữ nguyên.

---

### User Story 2 - Nhân viên chỉ xử lý đơn của shop mình (Priority: P1)

Chủ shop Mây xem, xác nhận và hủy đơn của Mây. Đơn của Nếp với họ là không tồn tại, kể cả khi họ biết mã đơn.

**Why this priority**: Đơn chứa tên, số điện thoại của khách và điều khiển tiền, tồn kho.

**Independent Test**: Tạo đơn ở hai shop rồi thử mọi lệnh đọc, xác nhận, hủy bằng quyền của shop kia.

**Acceptance Scenarios**:

1. **Given** mỗi shop có một đơn, **When** chủ shop Mây mở danh sách, **Then** chỉ thấy và chỉ đếm đơn của Mây.
2. **Given** mã đơn của Nếp, **When** chủ shop Mây xem, xác nhận hoặc hủy, **Then** nhận "không tìm thấy" và đơn, voucher, giữ hàng của Nếp không đổi.
3. **Given** đơn của Mây đã trả đủ, **When** chủ shop xác nhận, **Then** đơn, voucher, giữ hàng, lịch sử và sự kiện đều ghi cho Mây.

---

### User Story 3 - Giữ hàng hết hạn được nhả ở mọi shop (Priority: P1)

Khách không thanh toán trong hạn thì hàng được bán tiếp, dù đơn thuộc shop nào. Một đơn lỗi ở shop này không làm shop khác phải chờ.

**Why this priority**: Nếu chỉ nhả cho shop cũ, tồn kho của shop mới sẽ kẹt dần.

**Independent Test**: Cho đơn chưa trả của hai shop cùng quá hạn rồi chạy worker.

**Acceptance Scenarios**:

1. **Given** hai shop đều có đơn chưa trả đã quá hạn, **When** worker chạy, **Then** cả hai được nhả và mỗi thay đổi nằm ở đúng shop.
2. **Given** việc nhả hàng của một đơn bị lỗi, **When** worker chạy tiếp, **Then** đơn sau, kể cả của shop khác, vẫn được xử lý.

---

### User Story 4 - Hồ sơ khách theo từng shop (Priority: P2)

Tài khoản và mật khẩu dùng chung. Tên hiển thị và số điện thoại mua hàng của Lan ở Mây tách khỏi hồ sơ ở Nếp.

**Why this priority**: Đơn cần đúng hồ sơ khách, nhưng luồng mở hồ sơ ở shop mới chưa mở cho người dùng.

**Independent Test**: Một tài khoản có hồ sơ ở hai shop, đổi số điện thoại ở một bên rồi đọc bên kia.

**Acceptance Scenarios**:

1. **Given** Lan có hồ sơ ở hai shop, **When** đổi số điện thoại ở Mây, **Then** hồ sơ ở Nếp giữ nguyên.
2. **Given** một số điện thoại chỉ có ở Nếp, **When** dùng số đó đăng nhập vào Mây, **Then** bị từ chối giống sai mật khẩu.
3. **Given** khách mới đăng ký tại một shop, **When** đăng ký xong, **Then** hồ sơ mua hàng thuộc đúng shop đó.

### Edge Cases

- Một người vừa là chủ Mây vừa là khách của Nếp. Quyền ở Mây không mở được đơn ở Nếp.
- Mã khách, mã giỏ hoặc mã dòng giỏ của shop khác được gửi lên. Kết quả giống mã không tồn tại.
- Voucher giới hạn lượt. Lượt dùng ở Nếp không trừ vào hạn mức ở Mây.
- Địa chỉ cũ không nêu shop. Hệ thống phục vụ `happyshop`. Không xác định được shop thì báo dịch vụ tạm ngưng, không đoán shop.
- Shop tạm ngưng vẫn được nhả hàng quá hạn.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Hệ thống PHẢI giới hạn đọc và ghi giỏ hàng trong shop đang mua, gồm cả tìm biến thể sản phẩm.
- **FR-002**: Danh sách voucher, kiểm điều kiện, giữ, dùng và trả lượt PHẢI tính riêng từng shop.
- **FR-003**: Đặt hàng PHẢI từ chối khách, sản phẩm, voucher và điểm nhận của shop khác, đồng thời không để lại thay đổi nào.
- **FR-004**: Khóa đặt hàng và khóa giữ hàng PHẢI độc lập giữa các shop.
- **FR-005**: Danh sách, số đếm và chi tiết đơn PHẢI chỉ gồm đơn của shop trong quyền truy cập, kể cả với quyền toàn shop.
- **FR-006**: Xác nhận và hủy đơn của shop khác PHẢI trả "không tìm thấy" và không đổi dữ liệu.
- **FR-007**: Tạo, xác nhận, nhả và xuất hàng giữ cho đơn PHẢI chỉ tác động tồn của shop sở hữu đơn.
- **FR-008**: Worker hết hạn PHẢI xử lý mọi shop. Mỗi lần nhả chỉ tác động shop của lượt giữ đó.
- **FR-009**: Đăng ký, đăng nhập và sửa hồ sơ khách PHẢI dùng hồ sơ của một shop xác định.
- **FR-010**: Đơn, dòng đơn, lịch sử, lượt voucher, lượt giữ, biến động tồn và sự kiện mới PHẢI ghi rõ shop.
- **FR-011**: Địa chỉ cũ PHẢI tiếp tục phục vụ `happyshop` với cùng định dạng trả lời.

### Key Entities

- **Hồ sơ khách**: thông tin mua hàng của một tài khoản tại một shop.
- **Giỏ và dòng giỏ**: thuộc một hồ sơ khách.
- **Voucher và lượt dùng**: mã duy nhất trong shop, lượt dùng gắn với đơn cùng shop.
- **Đơn, dòng đơn, lịch sử**: bản chụp lần mua, thuộc một shop và một điểm nhận của shop đó.
- **Lượt giữ hàng**: phần tồn dành cho một dòng đơn, có hạn.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% lệnh ở các mục trên khi nhận mã của shop khác để lại 0 thay đổi ở cả hai shop.
- **SC-002**: Hai shop có cùng voucher, mã hàng và khóa đặt hàng hoàn tất đặt, xác nhận, hủy với đủ số bản ghi ở đúng shop.
- **SC-003**: Sau một vòng quét, 100% lượt giữ quá hạn đủ điều kiện của cả hai shop được nhả.
- **SC-004**: 100% bài kiểm tra đang có của `happyshop` tiếp tục đạt.
- **SC-005**: Bỏ thử từng điều kiện lọc shop mới thêm, mỗi điều kiện đều bị bài kiểm tra phát hiện hoặc có lý do ghi trong [research](research.md).

## Assumptions

- Dữ liệu và khóa ngoại theo shop đã có từ migration 0008. Không đổi schema.
- Một tài khoản đã có, lần đầu mua ở shop khác, chưa tự có hồ sơ khách tại đó. Việc này thuộc luồng mua hàng nhiều shop (T25).
- Thanh toán, hoàn tiền, trả hàng và giao hàng thuộc T07d. Phần này chỉ gọi chúng như hiện có.
- Đánh giá, hội thoại, thông báo và thống kê thuộc T07e. Kênh thời gian thực và AI thuộc T08.
- Địa chỉ web có tên shop thuộc T09 trở đi.
