# Feature Specification: Hoàn tiền, đơn có sự cố và đối soát VNPay

**Feature Branch**: `feat/refund-reconcile`

**Created**: 2026-12-26

**Status**: Implemented

**Input**: [T31](../../docs/platform/todo.md), phần còn lại. Theo [spec đặt hàng](../../docs/platform/specs/store-commerce.md) BR-5, BR-6 và [ADR-0006](../../docs/adr/0006-order-lifecycle.md).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Không giao được thì khách nhận lại tiền (Priority: P1)

Khách đã trả qua VNPay nhưng hàng hỏng hoặc thiếu. Nhân viên báo sự cố, chủ shop hoàn tiền rồi đơn được đóng.

**Why this priority**: Hiện đơn đã trả tiền không hủy được. Tiền của khách và hàng bị giữ mãi.

**Independent Test**: Một đơn đã trả đi từ báo sự cố tới hoàn xong. Hàng và voucher quay lại, sổ ghi đủ khoản thu và khoản hoàn.

**Acceptance Scenarios**:

1. **Given** đơn đã trả và chưa giao, **When** nhân viên của chi nhánh báo sự cố kèm lý do, **Then** đơn chuyển sang "có sự cố" và không bàn giao được cho tới khi có người xử lý.
2. **Given** đơn đã trả và chưa giao, **When** chủ shop tạo khoản hoàn, **Then** có đúng một khoản hoàn chờ chuyển tiền, bằng số đã thu, kể cả khi bấm hai lần.
3. **Given** một khoản hoàn đang chờ, **When** chủ shop đã chuyển tiền và nhập mã giao dịch, **Then** khoản hoàn hoàn tất, đơn được hủy, hàng và voucher quay lại trong cùng một giao dịch.
4. **Given** chủ shop tạo khoản hoàn nhầm, **When** bỏ khoản hoàn, **Then** đơn có thể chuẩn bị và giao tiếp.
5. **Given** nhân viên bán hàng hoặc quản lý chi nhánh, **When** tạo hoặc hoàn tất khoản hoàn, **Then** bị từ chối.

---

### User Story 2 - Khách bỏ dở VNPay thì hàng được nhả (Priority: P1)

Khách mở trang VNPay rồi đóng lại. Hệ thống tự hỏi VNPay và nhả hàng khi chắc chắn khách không trả.

**Why this priority**: VNPay không báo gì khi khách bỏ dở. Hiện đơn đó giữ hàng mãi.

**Independent Test**: Tạo khoản VNPay, không gửi IPN. Khi VNPay trả lời không có giao dịch, đơn tự hủy và hàng quay lại.

**Acceptance Scenarios**:

1. **Given** một khoản đã quá hạn thanh toán và chưa có kết quả, **When** VNPay trả lời không có hoặc không thành công, **Then** khoản đó thất bại và đơn tự hủy theo luật hết hạn.
2. **Given** khách đã trả nhưng IPN bị mất, **When** hệ thống hỏi VNPay, **Then** khoản được ghi nhận như khi có IPN. IPN tới sau không ghi thêm lần nào.
3. **Given** VNPay không trả lời, trả lời sai chữ ký hoặc trạng thái chưa rõ, **When** hệ thống hỏi, **Then** không đổi gì và hỏi lại sau.

---

### User Story 3 - Tiền tới sau khi đơn đã hủy (Priority: P2)

**Acceptance Scenarios**:

1. **Given** đơn đã hủy, **When** IPN thành công tới muộn, **Then** ghi nhận tiền, đơn vẫn hủy và chủ shop hoàn được khoản đó.

### Edge Cases

- Hai người cùng tạo khoản hoàn: một khoản. Hai người cùng hoàn tất: một lần, mã khác nhau thì người sau được báo.
- Đơn đã bàn giao: không hoàn ở đây. Đổi trả là việc riêng, nằm ngoài P0.
- Đơn chưa trả tiền: hủy thẳng, không có bước sự cố.
- Tài khoản VNPay đã đổi: hỏi bằng tài khoản đã ký khoản đó.
- Hai worker chạy cùng lúc: mỗi khoản chỉ một worker hỏi trong một lượt.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Tổng hoàn không bao giờ vượt số đã thu. Khoản hoàn P0 luôn bằng cả khoản thu.
- **FR-002**: Mỗi khoản hoàn ghi người tạo, lý do, người hoàn tất, mã giao dịch và thời điểm.
- **FR-003**: Chỉ chủ shop, hoặc quản trị nền tảng, tạo, hoàn tất và bỏ khoản hoàn.
- **FR-004**: Khoản hoàn đang chờ chặn xác nhận, sẵn sàng, bàn giao và hủy.
- **FR-005**: Chỉ tin câu trả lời của VNPay khi đúng chữ ký, đúng mã kết nối, đúng khoản và đúng số tiền.
- **FR-006**: Người của shop xem được khoản thu và khoản hoàn của đơn trong chi nhánh mình.

## Success Criteria *(mandatory)*

- **SC-001**: Không còn đơn nào kẹt vì khách bỏ dở VNPay quá một giờ, khi VNPay trả lời được.
- **SC-002**: Mọi đơn đã trả đều có đường tới một trong hai kết cục: bàn giao, hoặc hoàn tiền rồi hủy.

## Assumptions

- Chủ shop tự chuyển tiền qua trang merchant của VNPay hoặc ngân hàng. Hệ thống ghi lại, không gọi API hoàn tiền.
- Chưa có tài khoản VNPay thật. Phần hỏi giao dịch được thử với máy chủ giả theo tài liệu của VNPay.
