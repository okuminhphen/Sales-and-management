# Feature Specification: Mỗi câu truy vấn nêu shop của dữ liệu

**Feature Branch**: `feat/shop-in-every-query`

**Created**: 2026-12-25

**Status**: Implemented

**Input**: [T12b](../../docs/platform/todo.md): thêm shop vào các câu truy vấn còn thiếu, kiểm tự động trong CI, rồi bỏ khóa riêng của `id` nếu không câu nào còn cần.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Dữ liệu của shop không lẫn khi có người quên lọc (Priority: P1)

Người viết mã quên nêu shop trong một câu truy vấn thì test đỏ ngay trên PR, kèm tên file, dòng và bảng bị quên.

**Why this priority**: Trước đây chỉ câu đầu tiên của một thao tác lọc shop, các câu sau tin vào khóa ngoại. Một câu mới quên lọc thì không có gì báo.

**Independent Test**: Bỏ shop khỏi một câu truy vấn bất kỳ rồi chạy test của luồng đó.

**Acceptance Scenarios**:

1. **Given** một câu đọc hoặc ghi dữ liệu của shop mà không nêu shop, **When** chạy test tích hợp, **Then** test đỏ và nêu đúng file, dòng, bảng.
2. **Given** một câu nối hai bảng mà chỉ một bảng nêu shop, **When** chạy test, **Then** test đỏ và nêu bảng còn lại.
3. **Given** AI service đọc dữ liệu của shop, **When** chạy test của AI service, **Then** quy tắc tương tự được áp dụng.

---

### User Story 2 - Tìm bản ghi vẫn nhanh khi nền tảng lớn (Priority: P1)

Mở một đơn, một sản phẩm hoặc một phiếu kho chỉ đọc dữ liệu của shop đó, dù nền tảng có bao nhiêu shop.

**Independent Test**: Đo trên 500.000 đơn và 199.920 SKU.

**Acceptance Scenarios**:

1. **Given** nhiều shop, **When** tìm bản ghi trong một shop, **Then** thời gian không phụ thuộc tổng số bản ghi của nền tảng.
2. **Given** nhiều sự kiện chưa có nơi nhận, **When** worker nhận việc kế tiếp, **Then** worker không đọc qua các sự kiện đó.

---

### User Story 3 - Việc cố ý chạy trên mọi shop được nói rõ (Priority: P2)

Worker và callback thanh toán phải tìm trên mọi shop. Người đọc mã thấy ngay lý do ở câu truy vấn đó.

**Acceptance Scenarios**:

1. **Given** một câu cố ý đọc mọi shop, **When** câu có ghi lý do, **Then** kiểm tra cho qua. Thiếu lý do thì test đỏ.

### Edge Cases

- Ảnh chỉ được xóa khi không shop nào còn hiện nó, nên câu kiểm này đọc mọi shop.
- Cổng thanh toán gọi lại chỉ nêu mã khoản. Shop lấy từ khoản tìm được.
- Vai trò toàn nền tảng không thuộc shop nào nên bảng cấp vai trò nằm ngoài kiểm tra.
- Câu lệnh do test, migration và seed gửi không bị kiểm.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Mọi câu của API và AI service đọc hoặc ghi bảng thuộc shop PHẢI nêu shop cho từng bảng.
- **FR-002**: CI PHẢI đỏ khi test chạy qua một câu vi phạm FR-001, và báo file, dòng, bảng.
- **FR-003**: Câu cố ý đọc mọi shop PHẢI ghi lý do ngay trong câu.
- **FR-004**: Database KHÔNG giữ khóa chỉ để tìm bản ghi mà không nêu shop. Mỗi bảng vẫn cấp số từ một bộ đếm chung.
- **FR-005**: Worker nhận việc PHẢI không đọc qua các sự kiện chưa có nơi nhận.
- **FR-006**: HTTP, sự kiện và giao diện PHẢI giữ nguyên. Nâng cấp PHẢI giữ nguyên mọi bản ghi.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Không câu nào mà test chạy qua còn thiếu shop, trừ câu có ghi lý do.
- **SC-002**: Lượng nhật ký ghi cho mỗi đơn và mỗi sản phẩm giảm ít nhất 10%.
- **SC-003**: Với 200.000 sự kiện, nhận một việc mất dưới 1 ms.

## Assumptions

- Kiểm tra chỉ thấy câu mà test chạy qua. Một câu không có test nào chạm tới sẽ không bị bắt.
- Chưa có server hay dữ liệu thật, nên được dừng API trong lúc nâng cấp.
