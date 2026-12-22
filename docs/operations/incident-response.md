# Xử lý sự cố

Cập nhật: 2026-12-22. Cách chữa từng triệu chứng nằm ở [runbook](runbook.md). Trang này nói ai làm gì và theo thứ tự nào.

> Chưa vận hành production nên chưa có lịch trực và kênh liên lạc. Phải phân công cả hai trước lần release đầu.

## Mức độ

| Mức | Ví dụ | Việc đầu tiên |
| --- | --- | --- |
| SEV1 | Lộ dữ liệu giữa hai shop, sai tiền hoặc tồn hàng loạt, không đặt được đơn | Chặn luồng lỗi ngay, kể cả khi phải tạm ngừng bán |
| SEV2 | Thanh toán không cập nhật, worker giữ hàng dừng, trang quản trị không vào được | Khôi phục dịch vụ, theo dõi đơn bị ảnh hưởng |
| SEV3 | Chatbot chậm, ảnh lỗi, một màn hình phụ hỏng | Ghi issue và sửa theo lịch |

Nghi ngờ giữa hai mức thì chọn mức nặng hơn.

## Vai trò

- **Người chỉ huy** quyết định mức, việc ưu tiên và lúc kết thúc.
- **Người xử lý** tìm nguyên nhân và thao tác trên hệ thống.
- **Người liên lạc** báo cho chủ shop và ghi mốc thời gian.

Một người có thể giữ nhiều vai trò, nhưng phải nói rõ ai là người chỉ huy.

## Trình tự

1. **Nhận.** Ghi giờ phát hiện, triệu chứng, phạm vi và `X-Request-ID`.
2. **Chặn.** Tắt cờ tính năng, dừng worker lỗi hoặc quay lại image trước. Chưa cần biết nguyên nhân.
3. **Giữ bằng chứng.** Lưu log và số liệu trước khi khởi động lại. Không xóa `inventory_movements`, `payment_events` và `outbox_events`.
4. **Chữa.** Sửa dữ liệu bằng script được người thứ hai đọc, chạy trong transaction, có câu lệnh đối soát trước và sau.
5. **Xác nhận.** Smoke test đăng nhập, đặt đơn, thanh toán và nhả giữ hàng.
6. **Nhìn lại.** SEV1 và SEV2 cần postmortem.

Khi dữ liệu cá nhân có thể đã lộ, thu hồi secret liên quan trước rồi xác định bảng và số người bị ảnh hưởng theo
[dữ liệu cá nhân](../quality/data-privacy.md). Người chịu trách nhiệm pháp lý quyết định việc thông báo.

## Mẫu postmortem

Lưu tại `docs/archive/incidents/YYYY-MM-DD-ten.md`. Không nêu lỗi của cá nhân. Không ghi dữ liệu khách.

```markdown
# <Tên sự cố>

Mức: SEV_ · Bắt đầu: · Phát hiện: · Kết thúc:

## Ảnh hưởng
Ai bị ảnh hưởng, bao nhiêu đơn, bao nhiêu tiền.

## Diễn biến
| Giờ | Việc |

## Nguyên nhân
Vì sao xảy ra, vì sao test và giám sát không thấy.

## Điều làm tốt và chưa tốt

## Việc phải làm
| Việc | Người | Hạn | Test hoặc cảnh báo ngăn lặp lại |
```
