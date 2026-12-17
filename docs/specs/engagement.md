# Spec: Đánh giá, yêu thích, hành vi, thông báo

Cập nhật: 2026-12-17 · Trạng thái: Đã triển khai · PRD: C-16…C-18
Code: `modules/review`, `modules/communication-ai` (behavior, favorites, notification)

## 1. Luật nghiệp vụ

- **BR-1 Đánh giá**: khách có hồ sơ customer; `rating` nguyên 1–5, có comment; mỗi khách một
  đánh giá/sản phẩm (`already_reviewed`). Khách sửa/xóa đánh giá của mình qua `/review/own/*`.
  Đọc đánh giá sản phẩm công khai.
- **BR-2 Yêu thích**: bật/tắt idempotent (`PUT /behavior/like/:productId`), xem trạng thái và
  danh sách yêu thích.
- **BR-3 Lượt xem**: `POST /behavior/view/:productId` cộng vào `customer_product_stats`; dữ liệu
  này (xem + thích ×5 + giỏ + mua) là tín hiệu cho gợi ý cá nhân hóa.
- **BR-4 Thông báo**: khách đọc danh sách, số chưa đọc và đánh dấu đã đọc thông báo của mình.

## 2. API

`GET /review/product/:productId`, `POST /review/add`, `GET /review/own/product/:id`,
`PUT|DELETE /review/own/:id`, `POST /behavior/view/:productId`, `POST|PUT /behavior/like/:productId`,
`GET /behavior/like-status/:productId`, `GET /behavior/favorites`,
`GET /notifications/my`, `GET /notifications/count`, `PATCH /notifications/:notificationId/read`.

## 3. Tiêu chí chấp nhận

- Given rating = 6, then 400 `invalid_review`.
- Given khách đã đánh giá sản phẩm, when đánh giá lần hai, then 409/`already_reviewed`.

## 4. Câu hỏi mở

Có yêu cầu "chỉ người đã mua mới được đánh giá" không? Hiện chưa kiểm tra lịch sử mua.
