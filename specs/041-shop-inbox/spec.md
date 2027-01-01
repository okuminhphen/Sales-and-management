# Hộp thư của shop

Chủ shop và người có quyền `conversation.manage.branch` ở phạm vi shop hoặc nền tảng trong ngữ cảnh hiện tại được xem và trả lời. Nhân viên chi nhánh nhận 403. Không chuyển người, phân công hay đổi trạng thái hội thoại.

## Hợp đồng web

Dùng `/api/v1/stores/:storeId` hoặc `/api/v1` của HappyShop. Thành công trả `{data}`, lỗi đọc `error.code`. ID và số thứ tự là chuỗi thập phân, thời gian là ISO UTC.

| Lệnh | Kết quả trong data |
| --- | --- |
| GET /conversations?filter=needs_reply&q=&before=&limit=20 | `{ conversations: Conversation[], nextCursor: string hoặc null }` |
| GET /conversations/count | `{ needsReply: number }` |
| GET /conversations/:id/messages?beforeSeq=&limit=30 | `{ conversation: Conversation, messages: Message[], nextBeforeSeq: string hoặc null }` |
| POST /conversations/:id/messages | Gửi `{clientMessageId, content, seenSeq?}`. Trả Message, 201 khi tạo, 200 khi gửi lại |
| PUT /conversations/:id/handled | Gửi `{seq}`, trả Conversation. Không lùi mốc hoặc vượt tin cuối |

- Conversation gồm `id, customer: {id, name}, lastMessage: {seq, senderType, preview, createdAt}, needsReply`. Danh sách bỏ hội thoại trống, mới nhất trước. Xem trước tối đa 120 ký tự. `needsReply` đúng khi `last_message_seq > staff_handled_seq`. Tìm tên khách trong shop. Lọc `needs_reply` (mặc định) hoặc `all`. Truyền nguyên con trỏ cho trang kế, limit 1–100.
- Message gồm `id, seq, senderType, senderName, content, createdAt`. Loại người gửi là `customer | staff | assistant | system`. Chỉ staff có thể có tên nhân viên. Trả null khi không có hồ sơ nhân viên tại shop. Hiển thị chữ thuần, tin cũ trước. Mỗi người gửi dùng khóa `clientMessageId` dài 1–191 ký tự gồm chữ ASCII, số hoặc `._:-`. Nội dung sau cắt khoảng trắng dài 1–5.000 ký tự.
- Gửi `seenSeq` bằng seq mới nhất đã thấy. Nếu có tin khách chưa thấy, vẫn cần trả lời. Khi thiếu mốc, giữ dấu cho tin khách chưa xử lý. Gửi lại không phát socket lần hai.
- Sai đầu vào trả 400. Không tìm thấy trong shop trả 404 `CONVERSATION_NOT_FOUND`. Khách bị khóa hoặc hội thoại đã đóng vẫn đọc được, gửi mới trả 409 `CONVERSATION_NOT_SENDABLE`. Dùng lại khóa với nội dung khác trả 409 `MESSAGE_DEDUPLICATION_CONFLICT`.

## Trang quản trị

Mục Tin nhắn chỉ hiện với chủ shop và người có quyền toàn shop, kèm số hội thoại cần trả lời. Danh sách tự làm mới mỗi 30 giây, hội thoại đang mở mỗi 10 giây, dừng khi ẩn tab hoặc hết phiên. Không dùng socket ở phía shop.

- Nháp giữ riêng theo từng hội thoại khi chuyển qua lại. Gửi lỗi thì giữ nguyên chữ, gửi lại dùng cùng `clientMessageId`.
- Tin vừa gửi có `seq` khác `seenSeq + 1` nghĩa là có tin chưa đọc hoặc tin đã lưu từ lần trước. Khi đó web đọc lại từ máy chủ, không tự đổi trạng thái.
- Đọc trang kế bị lỗi thì giữ nguyên phần đang hiện.
