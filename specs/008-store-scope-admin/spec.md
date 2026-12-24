# Feature Specification: Khu quản trị theo shop

**Feature Branch**: `feat/store-scope-admin`

**Created**: 2026-12-24

**Status**: Implemented

**Input**: Phần còn lại của [T09](../../docs/platform/todo.md): khu quản trị theo `storeId`. Chủ shop vào đúng shop của mình, nhân viên không thấy
shop khác. Trang `/admin` cũ vẫn là của HappyShop. Tiếp nối [trang mua hàng theo shop](../007-store-scope-web/spec.md).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Chủ shop quản lý đúng shop của mình (Priority: P1)

Minh có hai shop, Mây và Nếp, đều còn là bản nháp. Từ danh sách cửa hàng, Minh mở khu quản trị của Mây, đăng nhập, rồi thêm danh mục, sản phẩm và
điểm bán cho Mây trước ngày mở bán.

**Why this priority**: Khu quản trị đang chỉ chạy cho HappyShop. Chủ shop mới tạo được bản nháp nhưng không có chỗ nào nhập hàng.

**Independent Test**: Hai shop nháp có hai chủ. Mỗi chủ làm hết các việc quản trị ở shop mình rồi thử ở shop kia.

**Acceptance Scenarios**:

1. **Given** Mây chưa mở bán, **When** Minh đăng nhập khu quản trị của Mây, **Then** thấy tên Mây và quản lý được sản phẩm, kho, đơn, banner, voucher và chi nhánh của Mây.
2. **Given** Minh đang ở khu quản trị của Mây, **When** sửa số trong địa chỉ sang shop của người khác, **Then** phải đăng nhập và không đăng nhập được.
3. **Given** Minh ở khu quản trị của Mây, **When** mở một đơn, sản phẩm hoặc chi nhánh của Nếp, **Then** nhận kết quả như không tồn tại.
4. **Given** Minh mở Mây và Nếp trong cùng một tab, **When** đăng xuất ở Mây, **Then** phiên ở Nếp vẫn còn.
5. **Given** liên kết `/admin` cũ, **When** nhân viên HappyShop mở, **Then** mọi thứ như trước.

---

### User Story 2 - Nhân viên chỉ thấy phần được giao (Priority: P1)

An quản lý một chi nhánh của Mây. An đăng nhập khu quản trị của Mây và chỉ thấy đơn, tồn kho của chi nhánh đó. Mất quyền thì mất ngay.

**Why this priority**: Nhân viên của một shop thấy đơn hoặc khách của shop khác là lộ dữ liệu kinh doanh.

**Independent Test**: Nhân viên có vai trò ở một shop thử vào shop khác, rồi bị thu hồi vai trò giữa phiên.

**Acceptance Scenarios**:

1. **Given** An quản lý chi nhánh ở Mây, **When** đăng nhập ở Mây, **Then** thấy chi nhánh của mình và không vào được phần của cả shop.
2. **Given** An không làm ở Nếp, **When** đăng nhập khu quản trị của Nếp hoặc HappyShop, **Then** nhận cùng câu trả lời như sai mật khẩu.
3. **Given** An đang làm việc, **When** chủ shop thu hồi vai trò, **Then** thao tác tiếp theo bị từ chối và An về trang đăng nhập.
4. **Given** quản trị hệ thống của HappyShop, **When** vào khu quản trị của Mây, **Then** bị từ chối.

---

### User Story 3 - Bản nháp không lộ ra ngoài (Priority: P1)

Người ngoài đoán được số của Mây cũng không đọc được gì trước ngày mở bán.

**Why this priority**: Khu quản trị mở được cả shop nháp, nên đây là đường mới có thể làm lộ sản phẩm và giá chưa công bố.

**Independent Test**: Gọi mọi loại yêu cầu tới địa chỉ quản trị của một shop nháp khi chưa đăng nhập và khi chỉ là khách.

**Acceptance Scenarios**:

1. **Given** Mây chưa mở bán, **When** người chưa đăng nhập đọc sản phẩm, banner, voucher qua địa chỉ quản trị, **Then** bị từ chối.
2. **Given** Lan là khách của Mây, **When** dùng phiên khách ở địa chỉ quản trị, **Then** bị từ chối như người chưa đăng nhập.
3. **Given** một số không thuộc shop nào, **When** gọi địa chỉ quản trị, **Then** câu trả lời giống hệt shop có thật mà người gọi không có quyền.

### Edge Cases

- Mất mạng khi đọc tên shop: báo lỗi kèm nút thử lại, không đăng xuất.
- Tài khoản đăng nhập được nhưng vai trò chưa có màn hình quản trị: báo rõ và cho đăng xuất, không lặp chuyển trang.
- Tên shop dài: không đẩy vỡ thanh bên và đầu trang.
- Shop đang tạm ngưng: chủ shop vẫn vào được để xử lý đơn cũ. Chặn sửa trang và xuất bản thuộc T15.
- HappyShop cũng có số: mở theo số vẫn là HappyShop, phiên riêng với `/admin`.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Shop của khu quản trị PHẢI lấy từ địa chỉ. Địa chỉ `/admin` không nêu shop là của HappyShop.
- **FR-002**: Mọi yêu cầu qua địa chỉ quản trị, trừ đăng nhập, PHẢI có phiên của người điều hành shop đó. Kiểm trước khi đọc bất kỳ dữ liệu nào.
- **FR-003**: Quyền PHẢI được đọc lại ở từng yêu cầu trong shop của địa chỉ. Vai trò ở shop khác và quyền nền tảng không có giá trị.
- **FR-004**: Shop không tồn tại và shop không có quyền PHẢI trả lời giống nhau.
- **FR-005**: Phiên quản trị và dữ liệu khôi phục thao tác PHẢI tách theo shop trên trình duyệt.
- **FR-006**: Khu quản trị PHẢI hiện tên shop đang quản lý ở mọi trang sau khi đăng nhập, và không nhắc HappyShop ở shop khác.
- **FR-007**: Chủ shop PHẢI mở được khu quản trị từ danh sách cửa hàng của mình.
- **FR-008**: Kích thước và vai trò dùng chung cả nền tảng PHẢI vẫn chỉ do quản trị hệ thống sửa.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 0 bản ghi của shop này đọc hoặc sửa được từ khu quản trị của shop khác.
- **SC-002**: 0 yêu cầu tới shop nháp trả dữ liệu cho người không điều hành shop đó.
- **SC-003**: Chủ shop mới nhập được danh mục, sản phẩm và điểm bán đầu tiên mà không cần người vận hành chạy lệnh.
- **SC-004**: 100% liên kết `/admin` cũ chạy như trước.

## Assumptions

- Đăng nhập riêng ở từng shop, như trang mua hàng. Trang chọn shop sau khi đăng nhập thuộc T10.
- Cấp vai trò cho nhân viên thuộc T06b. Tới lúc đó nhân viên của shop mới được kiểm bằng dữ liệu thử.
- Danh sách cửa hàng nằm trong Studio, đang tắt mặc định bằng cờ. Chủ shop vẫn mở được bằng địa chỉ trực tiếp.
- Nút xuất bản thuộc T14.
