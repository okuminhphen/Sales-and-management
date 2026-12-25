# Feature Specification: Tạo shop có sẵn danh mục theo ngành

**Feature Branch**: `feat/store-create`

**Created**: 2026-12-25

**Status**: Implemented

**Input**: [T10](../../docs/platform/todo.md): tạo shop, ngành mặc định, điểm vào trang nháp. Chạy S1, S4 và replay đồng thời của
[store-access](../../docs/platform/specs/store-access.md).

Lệnh tạo shop có từ [Studio M1a](../../docs/platform/studio-m1a.md) nhưng shop mới trống trơn: danh mục chỉ là tên gợi ý, chưa có trong khu quản trị.
Danh sách shop chỉ hiện shop mình sở hữu, nên nhân viên không biết vào đâu để làm việc.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Shop mới có danh mục để dùng ngay (Priority: P1)

Hà mở Góc Phố theo giải pháp tổng hợp. Vào khu quản trị, Hà thấy sẵn Giày dép, Quần áo, Điện tử, Tạp hóa và Nội thất, rồi đổi tên hoặc xóa nhóm không bán.

**Why this priority**: Sản phẩm phải thuộc một danh mục. Chưa có danh mục thì bước đầu tiên của chủ shop là một form trống.

**Independent Test**: Tạo shop ở cả bốn giải pháp, đọc danh mục trong khu quản trị của shop, đổi tên một nhóm và xóa một nhóm.

**Acceptance Scenarios**:

1. **Given** một trong bốn giải pháp, **When** tạo shop, **Then** khu quản trị của shop có đúng các nhóm mà Studio đã gợi ý, theo cùng thứ tự.
2. **Given** shop tổng hợp, **When** tạo xong, **Then** Giày dép và Quần áo dùng biểu mẫu thời trang, Điện tử dùng điện tử, Nội thất dùng nội thất, Tạp hóa dùng tổng hợp.
3. **Given** shop vừa tạo, **When** chủ shop đổi tên hoặc xóa nhóm chưa có hàng, **Then** thực hiện được như danh mục tự thêm.
4. **Given** shop tổng hợp, **When** thêm nhóm con Sneaker trong Giày dép, **Then** Sneaker cũng dùng biểu mẫu thời trang.
5. **Given** hai shop cùng giải pháp, **When** một shop sửa danh mục, **Then** shop kia không đổi.

---

### User Story 2 - Tạo một lần là một shop (Priority: P1)

Mạng chập chờn, Hà bấm Tạo nhiều lần. Người khác cũng đang giành cùng địa chỉ. Kết quả luôn rõ ràng: có shop hoặc không, không có shop dở dang.

**Why this priority**: Địa chỉ shop không dùng lại được. Một shop dở dang giữ mất địa chỉ mà chủ shop muốn.

**Independent Test**: Gửi đồng thời cùng một lệnh, hai tài khoản giành cùng địa chỉ, và làm hỏng lần lượt từng bước ghi.

**Acceptance Scenarios**:

1. **Given** một lệnh tạo gửi đồng thời nhiều lần với cùng khóa, **When** tất cả trả về, **Then** cùng một shop, một bộ danh mục và một sự kiện.
2. **Given** hai tài khoản gửi `Goc-Pho` và `goc-pho` cùng lúc, **When** cả hai trả về, **Then** đúng một shop được tạo, người còn lại nhận `SLUG_TAKEN`.
3. **Given** bất kỳ bước ghi nào hỏng, **When** lệnh dừng, **Then** không còn shop hay danh mục nào, địa chỉ vẫn trống và gửi lại cùng khóa thì tạo được.
4. **Given** shop đã tạo, **When** gửi lại lệnh cũ sau khi đã sửa danh mục và nháp, **Then** nhận câu trả lời ban đầu và không có gì bị ghi đè.

---

### User Story 3 - Thấy mọi shop mình làm việc (Priority: P2)

An là chủ shop Mây và là nhân viên bán hàng của Nếp. Trong Cửa hàng của tôi, An thấy cả hai kèm vai trò, và chỉ mở được bản nháp của Mây.

**Why this priority**: Nhân viên vẫn làm việc được bằng liên kết trực tiếp. Danh sách giúp họ khỏi phải nhớ địa chỉ.

**Independent Test**: Một tài khoản là chủ một shop và nhân viên một shop. Thu hồi quyền rồi đọc lại danh sách.

**Acceptance Scenarios**:

1. **Given** An có hai vai trò ở hai shop, **When** đọc danh sách, **Then** mỗi shop kèm đúng vai trò của An ở đó.
2. **Given** An chỉ mua hàng ở Góc Phố, **When** đọc danh sách, **Then** không có Góc Phố.
3. **Given** An bị thu hồi quyền hoặc hồ sơ nhân viên ngừng hoạt động, **When** đọc lại, **Then** shop đó biến mất.
4. **Given** shop An làm nhân viên, **When** xem trên Studio, **Then** có liên kết quản lý bán hàng và không có liên kết mở bản nháp.

### Edge Cases

- Vừa là chủ vừa có hồ sơ nhân viên ở cùng shop: hiện một dòng với vai trò chủ shop.
- Shop bị tạm ngưng: vẫn trong danh sách với trạng thái tạm ngưng. Gửi lại lệnh tạo cũ bị từ chối.
- Tên shop hoặc tên nhóm có dấu tiếng Việt: giữ nguyên dấu, địa chỉ nhóm được bỏ dấu.
- Giải pháp ngừng cho chọn mới: từ chối tạo và không ghi gì.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Tạo shop PHẢI ghi shop, danh mục ban đầu, bản nháp đầu tiên, sự kiện và nhật ký lệnh trong một giao dịch.
- **FR-002**: Danh mục ban đầu PHẢI lấy từ cùng một nơi với phần gợi ý trên Studio.
- **FR-003**: Mỗi danh mục PHẢI ghi biểu mẫu hàng của nó, thuộc tập biểu mẫu mà giải pháp của shop cho phép.
- **FR-004**: Danh mục chủ shop tự thêm PHẢI dùng biểu mẫu của nhóm cha, hoặc của giải pháp khi không có nhóm cha.
- **FR-005**: Danh mục ban đầu PHẢI sửa và xóa được như danh mục khác. Gửi lại lệnh tạo không được khôi phục nhóm đã xóa.
- **FR-006**: Câu trả lời của lệnh tạo PHẢI có mã shop, địa chỉ đã chuẩn hóa, bản nháp và phiên bản, đủ để mở thẳng trang nháp.
- **FR-007**: Danh sách shop PHẢI gồm shop tài khoản sở hữu và shop tài khoản đang làm nhân viên, kèm vai trò. Không gồm shop chỉ mua hàng.
- **FR-008**: Có tên trong danh sách không tự cho thêm quyền. Quyền vẫn kiểm lại ở mỗi yêu cầu.

### Key Entities

- **Danh mục**: thêm biểu mẫu hàng đang dùng. Xem [data-model.md](data-model.md).
- **Hồ sơ giải pháp**: mỗi nhóm gợi ý kèm biểu mẫu của nó.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% shop mới có danh mục ngay sau khi tạo, ở cả bốn giải pháp.
- **SC-002**: 0 shop, danh mục hoặc địa chỉ còn sót khi làm hỏng từng bước ghi.
- **SC-003**: 8 lệnh trùng gửi đồng thời cho đúng 1 shop và 8 câu trả lời giống nhau.
- **SC-004**: Danh sách shop khớp với khu quản trị thật: shop nào có tên thì vào được, vừa mất quyền thì vừa mất tên.

## Assumptions

- Bản nháp vẫn là cấu hình phiên bản 1. Chuyển sang [phiên bản 2](../011-storefront-contract/spec.md) thuộc T14.
- Chọn biểu mẫu khác cho một danh mục thuộc T18. Form sản phẩm theo biểu mẫu thuộc T12 và T13.
- Shop tạo trước thay đổi này không được thêm danh mục, chủ shop tự thêm. Chưa có môi trường đang chạy
  ([ADR-0003](../../docs/adr/0003-multi-store-platform.md)).
- Quản trị nền tảng vẫn vào HappyShop bằng `/admin`, không qua danh sách này.
- Giới hạn số shop mỗi tài khoản là việc cần làm trước khi mở đăng ký rộng, không thuộc phần này.
