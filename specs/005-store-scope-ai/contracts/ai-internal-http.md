# Contract: HTTP nội bộ từ API tới AI service

`storeId` là chuỗi số nguyên dương, bắt buộc. Thiếu hoặc sai trả 422.

| Endpoint | Tham số | Ghi chú |
| --- | --- | --- |
| `POST /chat?storeId=` | Body `{ message, history }` giữ nguyên | Chỉ dùng sản phẩm của shop |
| `GET /recommend/{product_id}?storeId=&limit=` | | 404 khi sản phẩm không có trong shop |
| `GET /recommend-product-for-user?storeId=&userId=&num=` | | Chỉ dùng hành vi ở shop |

Response giữ nguyên.

| API công khai | Shop gửi đi |
| --- | --- |
| `POST /api/v1/bot/chat` | `happyshop`, máy chủ tự xác định |
| `GET /api/v1/product/recommend/:productId` | `happyshop`, máy chủ tự xác định |
| `GET /api/v1/recommend-product` | Shop của phiên đăng nhập |

Không xác định được shop thì API trả 503 và không gọi AI.

**Triển khai**: API trước, AI sau. AI bản cũ bỏ qua `storeId`. Ngược lại thì AI mới từ chối API cũ.
