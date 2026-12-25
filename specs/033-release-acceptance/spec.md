# Feature Specification: Nghiệm thu hai shop và chuẩn bị vận hành

**Feature Branch**: `feat/release-acceptance`

**Created**: 2026-12-26

**Status**: Implemented

**Input**: [T35 và T36](../../docs/platform/todo.md). Theo [bài A–G](../../docs/platform/plan.md) và [ma trận tính năng](../../docs/platform/specs/online-retail.md).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Hai shop trùng tên mọi thứ vẫn bán đúng (Priority: P1)

Một bài thử đi trọn từ đặt hàng tới báo cáo, chỉ qua API mà trang web dùng.

**Independent Test**: Hai shop cùng SKU, mã voucher và khóa đặt hàng. Hai khách tranh món cuối.

**Acceptance Scenarios**:

1. **Given** còn một món, **When** hai khách đặt cùng lúc, **Then** đúng một người mua được.
2. **Given** VNPay gửi IPN hai lần, **When** shop hoàn tiền rồi bán lại món đó, **Then** tồn, voucher và báo cáo khớp nhau. Shop kia không đổi.
3. **Given** shop tổng hợp, **When** khách mua hai loại hàng trong một đơn, **Then** cả hai được trừ tồn và tính vào một đơn.

---

### User Story 2 - Người trực biết khi có việc bất thường (Priority: P1)

Khoản VNPay chưa rõ, hàng giữ quá hạn hoặc tiền của đơn đã hủy phải tự báo, kể cả khi worker đã chết.

**Independent Test**: Tạo từng trường hợp trong database rồi chạy lệnh kiểm tra.

**Acceptance Scenarios**:

1. **Given** mọi thứ bình thường, **When** chạy `ops:check`, **Then** lệnh kết thúc với mã 0.
2. **Given** một khoản VNPay chưa rõ quá một giờ, **When** chạy lệnh, **Then** log mức lỗi nêu tên và số trường hợp, mã kết thúc là 1.
3. **Given** không đọc được database, **When** chạy lệnh, **Then** mã kết thúc là 2, khác với khi có trường hợp cần xử lý.
4. **Given** log của lệnh, **When** gửi cho kênh cảnh báo, **Then** không có dữ liệu khách hàng.

---

### User Story 3 - Một phần hỏng không kéo theo phần khác (Priority: P2)

**Acceptance Scenarios**:

1. **Given** dịch vụ AI dừng, **When** khách xem hàng và đặt đơn, **Then** mọi bước vẫn chạy.
2. **Given** web, API, AI và database đều dừng, **When** mở trang giới thiệu, **Then** trang và bản thử hiện đầy đủ, không gọi ra ngoài.
3. **Given** một shop bị tạm ngưng, **When** khách vào các shop khác, **Then** không có gì đổi.

---

### User Story 4 - Biết hệ thống chịu được bao nhiêu (Priority: P2)

**Independent Test**: Database thử có 200 shop, 200.000 đơn. Đo thời gian trả lời của các trang chính.

**Acceptance Scenarios**:

1. **Given** dữ liệu lớn, **When** 30 người dùng cùng lúc, **Then** 95% câu trả lời dưới 300 ms và không có lỗi 5xx.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Mỗi bài A–G có bằng chứng: test tự động, hoặc biên bản, hoặc ghi rõ chưa thử được và vì sao.
- **FR-002**: `ops:check` không phụ thuộc worker nào và chỉ đọc.
- **FR-003**: Dữ liệu thử tải chỉ ghi vào database có tên kết thúc bằng `_load`.
- **FR-004**: Runbook có cách tắt riêng AI và tạm ngưng một shop.

## Success Criteria *(mandatory)*

- **SC-001**: Không có lỗi cách ly dữ liệu, thất thoát tiền hoặc xuất bản trái ý trong các bài thử.
- **SC-002**: Khoản tiền chưa rõ được báo trong vòng 5 phút kể từ khi quá một giờ, nếu lệnh chạy mỗi 5 phút.
- **SC-003**: Số việc của một shop không chậm đi khi có thêm shop khác.

## Assumptions

- Số đo trên máy phát triển chỉ để tìm truy vấn chậm. Máy chủ thật phải đo lại.
- Bài B cần Gemini thật và chủ shop thật, nên nằm ở T37. VNPay cần tài khoản merchant thật.
