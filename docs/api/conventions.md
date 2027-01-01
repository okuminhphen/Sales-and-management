# Quy ước API

Cập nhật: 2026-12-24. Danh mục endpoint: [endpoints.md](endpoints.md).

## Cơ bản

- Base path: `/api/v1`. Health: `GET /health/live` (ngoài base path).
- Shop nằm trong đường dẫn: `/api/v1/shops/{slug}/…` nhận mọi route dưới `/api/v1/…` và chạy trong shop đó. Không nêu shop là
  `happyshop`. Shop chưa mở bán trả 404 `STORE_NOT_FOUND`, shop đã đóng trả 404 `STORE_CLOSED` ở mọi đường trừ đăng nhập và đọc đơn. Xem [hợp đồng địa chỉ](../../specs/007-store-scope-web/contracts/shop-address.md).
- `/api/v1/stores/{storeId}/…` cũng nhận mọi route đó, nhưng chỉ cho chủ và nhân viên của shop, kể cả khi shop còn là bản nháp. Chỉ
  `POST /admin/login` không cần phiên. Người khác nhận 401, giống hệt khi shop không tồn tại. Xem
  [hợp đồng khu quản trị](../../specs/008-store-scope-admin/contracts/admin-address.md).
- JSON UTF-8, body tối đa 1 MB; upload ảnh dùng `multipart/form-data`.
- Xác thực HTTP: header `Authorization: Bearer <token>`. Web lưu token trong `sessionStorage`
  (khóa riêng cho khách và back-office). API có đặt cookie `token` (`httpOnly`) nhưng middleware
  HTTP **không đọc** cookie này; chỉ Socket.IO dùng nó khi handshake không gửi token.
- Mọi response có header `X-Request-ID`; gửi kèm header này nếu muốn tự đặt ID để trace.
- DTO kiểm bằng Zod `.strict()`: field lạ → 400.

## Kiểu dữ liệu

| Loại | Định dạng | Ví dụ |
| --- | --- | --- |
| ID | Chuỗi số thập phân (BIGINT) | `"9007199254740993"` |
| Tiền | Chuỗi `DECIMAL(19,4)` | `"350000.0000"` |
| Thời gian | ISO-8601 UTC | `"2026-12-17T08:00:00.000Z"` |

Không parse ID/tiền thành `number` ở client khi tính toán.

## Định dạng response

Hiện có **hai** định dạng; endpoint mới phải theo định dạng chuẩn.

**Chuẩn (mục tiêu)**:

```json
// thành công
{ "data": { ... } }
// lỗi
{ "error": { "code": "ORDER_NOT_FOUND", "message": "Order not found", "requestId": "..." } }
```

**Cũ (đang dùng ở phần lớn route nghiệp vụ, web phụ thuộc)**:

```json
{ "EM": "Get order successfully", "EC": 0, "DT": { ... } }
```

`EC = 0` thành công, khác 0 là lỗi; luôn đọc HTTP status trước. Lỗi hạ tầng (404 route, JSON
hỏng, 413, 500, rate limit) đã dùng định dạng chuẩn.

## Mã HTTP

| Mã | Khi nào |
| --- | --- |
| 200/201 | Thành công |
| 400 | DTO sai, dữ liệu nghiệp vụ không hợp lệ |
| 401 | Chưa đăng nhập / token hết hạn / tài khoản không có hồ sơ hay vai trò trong shop |
| 403 | Không đủ quyền hoặc sai chi nhánh/chủ sở hữu |
| 404 | Không tìm thấy (hoặc ẩn tồn tại khi không có quyền đọc) |
| 409 | Xung đột: trùng email, idempotency conflict, trạng thái không cho phép |
| 413 | Body quá lớn |
| 429 | Vượt rate limit |
| 502 | Nhà cung cấp ngoài (AI, GHN) lỗi |
| 503 | Dependency nội bộ không sẵn sàng (DB, Redis khi fail-closed) |

## Idempotency

Thao tác tạo có thể bị gửi lại (checkout, điều chỉnh kho) nhận khóa do client sinh
(`checkoutKey`, `idempotencyKey`). Cùng khóa + cùng nội dung → trả kết quả cũ; khác nội dung → 409.

## Phân trang

Query `page` (≥ 1) và `limit` (1–100). Response chứa `page`, `limit`, `totalItems`.

## Rate limit

Redis, theo IP: đăng nhập/đăng ký 10/phút (fail-closed), chat `CHAT_RATE_LIMIT_*`, địa chỉ 60/phút,
gợi ý sản phẩm có giới hạn riêng.

## Realtime (Socket.IO)

| Sự kiện client gửi | Ý nghĩa |
| --- | --- |
| `join` / `leave` | Vào/rời room hội thoại (server kiểm quyền sở hữu) |
| `sendMessage` | Gửi tin nhắn trong hội thoại |
| `joinPayment` / `leavePayment` | Theo dõi trạng thái thanh toán của đơn mình |

Redis adapter phát sự kiện giữa nhiều replica API.

- Mỗi kết nối thuộc một shop, chọn bằng `auth.storeId` lúc bắt tay. Trang `/s/{slug}` gửi `storeId` nhận từ `GET /shops/{slug}`. Bỏ trống là `happyshop`. Không có quyền trong shop thì bị từ chối.
- Tin mới của khách và [phản hồi từ shop](../../specs/041-shop-inbox/spec.md) phát `newMessage` sau commit. Phản hồi có `senderType: "staff"` và nội dung chữ thuần ở `message`. Gửi lại HTTP không phát lần hai.
- Phòng nội bộ là `store:{storeId}:conversation:{id}` và `store:{storeId}:order:{id}`. Hội thoại và đơn của shop khác trả như không tồn tại.
- Mỗi lệnh đọc lại quyền. Kết nối đang mở được kiểm lại mỗi 30 giây và bị ngắt khi token hết hạn hoặc quyền thay đổi.
- `socket.io-client` không tự nối lại sau khi máy chủ ngắt. Lỗi bắt tay và việc client nên làm nằm ở [hợp đồng Socket.IO](../../specs/006-store-scope-realtime/contracts/socket.md).

## Hướng tới

1. Chuẩn hóa định dạng response cho route mới; route cũ đổi theo từng module, cập nhật parser web cùng PR.
2. Endpoint REST (`GET /products`, `POST /products`, `PATCH /products/:id`) thay kiểu `/product/create`.
3. Sinh OpenAPI từ schema Zod (ví dụ `zod-to-openapi`) để có tài liệu tự động như FastAPI `/docs`.
