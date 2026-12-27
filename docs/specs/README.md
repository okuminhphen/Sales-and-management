# Spec tính năng

Cập nhật: 2026-12-22. Mỗi spec mô tả hành vi **hiện tại** của một nhóm tính năng, đủ để
dev code và QA viết test. Khi hành vi đổi, sửa spec trong cùng pull request.
Spec của từng lần thay đổi nằm ở `specs/NNN-ten/`, xem [quy trình Spec Kit](../process/spec-kit.md).

| Spec | Phạm vi | ID trong PRD |
| --- | --- | --- |
| [auth-account](auth-account.md) | Đăng ký OTP, đăng nhập khách/quản trị, [gia hạn phiên](../../specs/034-session-renewal/spec.md), hồ sơ, mật khẩu | C-01…C-04, A-01 |
| [catalog](catalog.md) | Sản phẩm, biến thể, danh mục, banner, ảnh | C-05…C-07, A-03, A-04 |
| [cart-checkout](cart-checkout.md) | Giỏ hàng, gộp giỏ, voucher, checkout nhận tại cửa hàng | C-08…C-10, A-05 |
| [payment-vnpay](payment-vnpay.md) | Phương thức thanh toán, VNPay URL/IPN/return, trạng thái | C-12, C-13 |
| [orders-fulfillment](orders-fulfillment.md) | Đọc đơn, xác nhận, hủy, giao hàng GHN, địa chỉ | C-11, C-14, C-15, C-22, A-06, A-07 |
| [inventory-transfer](inventory-transfer.md) | Tồn kho, giữ hàng, yêu cầu nhập, phiếu chuyển | A-08…A-10 |
| [organization-admin](organization-admin.md) | Chi nhánh, nhân viên, vai trò, dashboard | A-02, A-11…A-14 |
| [engagement](engagement.md) | Đánh giá, yêu thích, lượt xem, thông báo | C-16…C-18 |
| [conversation](conversation.md) | Hội thoại, tin nhắn realtime | C-21 |
| [ai-chatbot](ai-chatbot.md) | Chatbot RAG, gợi ý sản phẩm, index catalog | C-19, C-20 |

Danh mục endpoint đầy đủ: [api/endpoints.md](../api/endpoints.md).

## Mẫu spec

```markdown
# Spec: <Tên tính năng>

Cập nhật: YYYY-MM-DD · Trạng thái: Đề xuất | Đã duyệt | Đã triển khai · Owner: <người>
PRD: <ID> · Liên quan: <spec/ADR khác>

## 1. Mục tiêu
Một đoạn: vấn đề và kết quả mong muốn.

## 2. User story
- Là <vai trò>, tôi muốn <hành động> để <lợi ích>.

## 3. Phạm vi / Ngoài phạm vi

## 4. Luật nghiệp vụ
Đánh số BR-1, BR-2… để test tham chiếu.

## 5. Trạng thái và chuyển trạng thái (nếu có)

## 6. API và dữ liệu
Endpoint, quyền, bảng chính, sự kiện outbox.

## 7. UI/UX
Màn hình, trạng thái loading/empty/error.

## 8. Tiêu chí chấp nhận
Given/When/Then, gồm cả trường hợp từ chối.

## 9. Câu hỏi mở
```
