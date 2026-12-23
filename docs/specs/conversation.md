# Spec: Hội thoại và tin nhắn realtime

Cập nhật: 2026-12-23 · Trạng thái: Một phần (khách ↔ bot; nhân viên tiếp nhận đang tắt) · PRD: C-21
Code: `modules/communication-ai` (conversation, message, handoff), `socket-v2.ts`, web `ChatRealTime`, `ConversationPage`
ADR: [0001 conversation handoff schema](../adr/0001-conversation-handoff-schema.md)

## 1. Luật nghiệp vụ

- **BR-1** Mỗi khách có tối đa một hội thoại đang mở; `POST /conversation/create` trả hội thoại
  hiện có nếu đã tồn tại.
- **BR-2** Hội thoại có `replyMode`: `bot | human | paused`. Hiện chỉ `bot` được dùng ở production.
- **BR-3** Tin nhắn gửi qua HTTP (`POST /message/send/:conversationId`) hoặc Socket.IO
  `sendMessage`; server kiểm tra quyền sở hữu hội thoại, không tin room membership do client khai.
- **BR-4** Socket.IO dùng Redis adapter để nhiều API replica cùng phát sự kiện.
- **BR-5** Handoff sang nhân viên (`conversation.manage.branch`) chỉ bật khi policy phân quyền
  hoàn tất.
- **BR-6** Hội thoại, tin nhắn và lịch sử thuộc một shop. Một tài khoản có hội thoại riêng ở từng shop. Hội thoại của
  shop khác trả như không tồn tại. Kết nối Socket.IO còn dùng phạm vi `happyshop` cho tới [T08](../platform/todo.md).

## 2. API / sự kiện

HTTP: `POST /conversation/create`, `GET /message/get/:conversationId`, `POST /message/send/:conversationId`.
Socket: `join`, `leave`, `sendMessage`, `joinPayment`, `leavePayment` (xem [api/conventions](../api/conventions.md#realtime-socketio)).

## 3. Tiêu chí chấp nhận

- Given khách A, when `join` hội thoại của khách B, then bị từ chối và không nhận tin.
