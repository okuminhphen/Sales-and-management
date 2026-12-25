# Feature Specification: Chốt biểu mẫu hàng và cấu hình trang cho bốn giải pháp

**Feature Branch**: `feat/storefront-contract`

**Created**: 2026-12-25

**Status**: Implemented

**Input**: [T02](../../docs/platform/todo.md): chốt cấu hình trang và mẫu dữ liệu cho bốn giải pháp, kiểm một đầu vào hợp lệ và một sai cho từng loại khối.
Phần quyết định sản phẩm mà việc này cần từ T01 đã được chủ dự án chọn ngày 2026-12-25, ghi ở [Clarifications](#clarifications).

Đây là bước chốt hợp đồng. Chưa có màn hình, API hay bảng nào đổi. T10, T12, T13 và T19 xây trên hợp đồng này nên phải chốt trước.

## Clarifications

### Session 2026-12-25

- Q: Bản đầu cho đăng loại hàng nào? → A: 18 loại phổ biến, trong đó shop tổng hợp có "hàng khác" cho sách, cây cảnh và những thứ chưa có biểu mẫu riêng.
- Q: Có bán hàng đã qua sử dụng không? → A: Không. Chỉ hàng mới, nên biểu mẫu không có mục tình trạng.
- Q: Bao nhiêu màu nền? → A: Giữ 4 màu đang có trong Studio. Trang giới thiệu vẫn cho thử 11 màu tới khi thêm.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Mỗi loại hàng hỏi đúng thông tin của nó (Priority: P1)

Hoàng đăng điện thoại 128 GB và 256 GB giá khác nhau. Lan đăng sofa có số đo mà không phải nhập cỡ. Tú bán giày, cà phê và sách trong cùng một shop, mỗi
món theo biểu mẫu riêng.

**Why this priority**: Hiện mọi sản phẩm bắt buộc có size. Điện thoại và sofa không đăng đúng được.

**Independent Test**: Đưa sản phẩm mẫu của cả 18 loại và các bản cố tình sai qua bộ kiểm, không cần database hay giao diện.

**Acceptance Scenarios**:

1. **Given** điện thoại có hai dung lượng, **When** mở bán, **Then** mỗi dung lượng là một SKU và có thể có giá riêng.
2. **Given** sofa không có lựa chọn nào, **When** mở bán, **Then** có đúng một SKU và phải đủ phòng, chất liệu, rộng, sâu, cao.
3. **Given** số đo âm hoặc viết `"180 cm"`, **When** lưu, **Then** bị từ chối và chỉ đúng ô sai.
4. **Given** đồng hồ, **When** thêm lựa chọn cỡ áo, **Then** bị từ chối.
5. **Given** bản nháp thiếu chất liệu, **When** lưu nháp, **Then** được. **When** mở bán, **Then** bị từ chối.
6. **Given** hai SKU cùng dung lượng và cùng màu nhưng ghi khác thứ tự, **When** lưu, **Then** bị từ chối vì trùng.

---

### User Story 2 - Trang chủ ghép từ các khối an toàn (Priority: P1)

Chủ shop chọn một trong ba cách bố trí của ngành mình, sau đó thêm, bỏ hoặc đổi chỗ các khối. Trang luôn hiển thị được và không chứa mã lạ hay đường dẫn ra ngoài.

**Why this priority**: Người sửa tay, trợ lý AI và trang bán hàng cùng đọc một cấu hình. Chưa chốt thì ba phần không làm song song được.

**Independent Test**: Mỗi loại khối có ít nhất một mẫu đúng và một mẫu sai. Mười hai bố cục có sẵn đều đạt.

**Acceptance Scenarios**:

1. **Given** bất kỳ giải pháp nào, **When** chọn một trong ba bố cục, **Then** có đủ trang chủ, danh sách và chi tiết. Ba bố cục khác nhau ở khối đầu trang hoặc cách tìm hàng, không chỉ khác màu.
2. **Given** shop thời trang, **When** thêm khối so sánh thông số hoặc bộ lọc RAM, **Then** bị từ chối vì ngành không có.
3. **Given** khối có HTML, đường dẫn ngoài hoặc trường lạ như giá, **When** lưu, **Then** bị từ chối và chỉ đúng khối sai.
4. **Given** trang chủ trống hoặc có 9 khối, **When** lưu, **Then** bị từ chối.

---

### User Story 3 - Nháp đã lưu không mất gì (Priority: P1)

Minh đã lưu nháp từ bản Studio đầu tiên, gồm tiêu đề, màu và bố cục. Khi trình dựng mới ra, nháp của Minh mở lên với đúng tiêu đề, màu và kiểu bố cục đó.

**Why this priority**: Nháp cũ được giữ nguyên trong lịch sử. Hiểu sai nó là đổi trang của khách mà không hỏi.

**Independent Test**: Chuyển mọi tổ hợp giải pháp và bố cục cũ, kiểm kết quả.

**Acceptance Scenarios**:

1. **Given** nháp cũ bất kỳ, **When** chuyển sang dạng mới, **Then** luôn thành công, giữ tiêu đề, màu và kiểu bố cục.
2. **Given** cấu hình dạng mới gửi vào chỗ đang nhận dạng cũ, **When** lưu, **Then** bị từ chối, không lưu nhầm.

### Edge Cases

- Tên lựa chọn khác nhau ở chữ hoa hoặc khoảng trắng ("Đen", " đen") được coi là một.
- Hàng đóng gói phải nói rõ khối lượng, thể tích hoặc số cái, kể cả khi chỉ có một quy cách.
- Bảo hành 0 tháng khác với chưa khai báo.
- Một giá trị lựa chọn chưa có SKU nào vẫn lưu được. Khách thấy là không có hàng.
- Khối trỏ tới danh mục, sản phẩm hoặc ảnh chỉ được kiểm dạng mã ở bước này. Kiểm mã đó thuộc đúng shop là việc của lệnh lưu ở T14.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Bốn hồ sơ hàng PHẢI gồm đúng 18 loại đã chốt. Mỗi loại khai báo thông tin bắt buộc, thông tin tùy chọn và các lựa chọn tạo ra SKU.
- **FR-002**: Giải pháp chuyên ngành chỉ dùng hồ sơ của ngành đó. Giải pháp tổng hợp dùng cả bốn.
- **FR-003**: Số đo, dung lượng và khối lượng PHẢI là số có đơn vị cố định theo ô nhập, có giới hạn trên và dưới.
- **FR-004**: Lưu nháp cho phép thiếu thông tin. Thông tin đã nhập PHẢI đúng. Mở bán yêu cầu đủ thông tin bắt buộc, giá dương và ít nhất một SKU.
- **FR-005**: Một sản phẩm có tối đa ba kiểu lựa chọn và 100 SKU. Mỗi SKU chọn đúng một giá trị cho từng kiểu đã khai báo. Không trùng tổ hợp, không trùng mã SKU.
- **FR-006**: Trang chủ có 1 đến 8 khối thuộc danh sách cố định. Cấu hình PHẢI có đủ màu, phông chữ, trang chủ, danh sách và chi tiết.
- **FR-007**: Cấu hình KHÔNG ĐƯỢC chứa giá, tồn, ưu đãi, HTML, đường dẫn tự nhập hoặc trường ngoài danh sách.
- **FR-008**: Bộ lọc và khối tìm theo thông số chỉ dùng được thông tin mà ngành của shop có.
- **FR-009**: Mỗi giải pháp PHẢI có ba bố cục dựng sẵn, dùng được khi tắt AI.
- **FR-010**: Dạng mới mang số phiên bản mới. Cấu hình phiên bản 1 PHẢI chuyển được sang dạng mới bằng một quy tắc cố định, không đoán.
- **FR-011**: Mỗi lỗi PHẢI chỉ ra vị trí sai để màn hình báo ngay cạnh ô nhập.
- **FR-012**: Dữ liệu mẫu PHẢI có bốn shop, phủ đủ 18 loại hàng, không chứa dữ liệu cá nhân, và dùng chung cho các dịch vụ khác ngôn ngữ.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 18/18 loại hàng có ít nhất một sản phẩm mẫu mở bán được.
- **SC-002**: 100% loại khối có ít nhất một mẫu đúng và một mẫu sai. Mẫu sai bị từ chối đúng vị trí đã ghi.
- **SC-003**: 12/12 bố cục dựng sẵn hợp lệ, và 12/12 tổ hợp nháp cũ chuyển được mà giữ nguyên tiêu đề và màu.
- **SC-004**: Thêm một loại hàng mới chỉ cần khai báo và dữ liệu mẫu, không sửa bộ kiểm.

## Assumptions

- Các quyết định còn lại của T01 (ngân sách AI, vòng đời đơn, giao tận nơi) không ảnh hưởng hợp đồng này, chốt trước T19 và T25.
- Điện thoại hoặc laptop khác RAM được đăng thành hai sản phẩm, giống sofa khác kích thước. Nhờ vậy lọc theo RAM không trả nhầm.
- Tiếng Việt và VND. Nhãn hiển thị nằm cùng khai báo.
- Bảng dữ liệu, form nhập hàng và trang hiển thị thuộc T10, T12, T13. Kiểm bằng Pydantic thuộc T19.
