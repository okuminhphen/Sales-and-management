# Contract: Sự kiện gửi qua RabbitMQ

Exchange `sales.domain-events` (topic, durable). Routing key là `eventType`. `messageId` là `eventId`.

```json
{
  "schemaVersion": 1,
  "eventId": "a32345aa-4113-4d3e-a89b-366e62640002",
  "storeId": "2",
  "eventType": "catalog.product.upserted",
  "aggregateType": "product",
  "aggregateId": "9007199254740993",
  "payload": { "product_id": "9007199254740993" },
  "occurredAt": "2026-12-24T00:00:00.000Z"
}
```

- `storeId` và `schemaVersion` mới có từ T08a. Các trường khác giữ nguyên.
- ID là chuỗi vì có thể vượt giới hạn số nguyên an toàn của JavaScript.
- Một sự kiện có thể tới nhiều lần và sai thứ tự. Bên nhận chống trùng theo `eventId` hoặc đọc lại trạng thái từ PostgreSQL.
- Sự kiện thiếu `storeId` không được gán cho `happyshop`. Bên nhận phải cách ly nó.
- Thêm loại sự kiện: có hàng đợi nhận trước, rồi mới thêm vào `PUBLISHABLE_V2_EVENT_TYPES`.
