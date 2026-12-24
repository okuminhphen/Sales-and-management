# Contract: Socket.IO

## Bắt tay

| Trường trong `auth` | Bắt buộc | Ý nghĩa |
| --- | --- | --- |
| `token` | Có, trừ khi có cookie `token` | Access token của phiên |
| `storeId` | Không | Shop của kết nối. Bỏ trống là `happyshop` |

| Lỗi `connect_error` | Khi nào | Client nên làm |
| --- | --- | --- |
| `UNAUTHORIZED` | Token sai hoặc hết hạn, shop sai định dạng, không có quyền trong shop | Không tự thử lại |
| `AUTHORIZATION_UNAVAILABLE` | Máy chủ chưa đọc được quyền | Thử lại sau vài giây |

## Trong lúc kết nối

- Lệnh `join`, `leave`, `sendMessage`, `joinPayment`, `leavePayment` và sự kiện `newMessage`, `socketError` giữ nguyên dữ liệu.
- Hội thoại hoặc đơn của shop khác trả `FORBIDDEN_CONVERSATION`, `FORBIDDEN_ORDER` hoặc `MESSAGE_REJECTED`, giống ID không tồn tại.
- Khi token hết hạn hoặc quyền thay đổi, máy chủ ngắt trong khoảng 30 giây. Client nhận `disconnect` với lý do `io server disconnect` và phải tự gọi
  `connect()` nếu muốn nối lại.

## Phòng (nội bộ)

`store:{storeId}:conversation:{conversationId}` và `store:{storeId}:order:{orderId}`.
