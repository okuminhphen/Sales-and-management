# Kiến trúc AI Service (apps/ai-service)

Cập nhật: 2026-12-17. Chi tiết thư mục và thứ tự đọc code: [README AI service](../../apps/ai-service/README.md).
Contract agent: [docs/ai](../ai/) và `contracts/chatbot-agent.v1.json`.

## Vai trò

FastAPI private (không public ra Internet), chỉ API Node gọi. Cung cấp `/chat`,
`/recommend/{product_id}`, `/recommend-product-for-user`, `/health/live`; cùng hai entry point
nền: `sales-ai-sync-catalog` (index toàn bộ) và consumer RabbitMQ `catalog.product.*`.

## Tầng

```text
app/
  main.py            composition root, lifecycle
  api/               route FastAPI, DTO, middleware log + X-Request-ID
  application/       ChatService, RecommendationService, ports, contracts
  domain/            Product, UserSignal (không phụ thuộc HTTP/DB)
  infrastructure/    PostgreSQL (SQLAlchemy async + asyncpg), Qdrant, Gemini chat/embedding
  scripts/           sync catalog, consumer sự kiện
```

Đây là ports-and-adapters chuẩn: application chỉ biết port, adapter thay được (test dùng fake).
Được kiểm tra tự động bởi `tests/test_architecture.py`.

## Nhận xét

| Điểm | Đề xuất |
| --- | --- |
| Đọc thẳng bảng PostgreSQL của API (`products`, `customer_product_stats`, `orders`…) | Dùng user PostgreSQL **chỉ-đọc** riêng; thêm contract test schema chạy trong CI của API khi migration đổi bảng này |
| Không có xác thực service-to-service, dựa vào network private | Thêm header token nội bộ (`AI_INTERNAL_TOKEN`) API gửi, AI kiểm tra |
| Mỗi request tải toàn bộ catalog + fit TF-IDF | Cache vectorizer/ma trận, làm mới theo event catalog hoặc TTL |
| `database_user` mặc định `postgres` | Bỏ mặc định, bắt buộc cấu hình ở production |

## Luồng RAG catalog

Mỗi sản phẩm ngắn được index thành một vector với `name + category + description`; không
chunk máy móc theo từng đoạn. Khi chat, AI kết hợp thứ hạng semantic Qdrant và lexical
TF-IDF (fallback khi Qdrant/embedding lỗi), đọc lại product từ PostgreSQL, rồi chỉ đưa tối đa
`RAG_PRODUCT_LIMIT` product và `RAG_DESCRIPTION_CHAR_LIMIT` ký tự mô tả/product vào Gemini.
Client có thể gửi tối đa 6 lượt lịch sử `{ role: "user" | "assistant", content }`; API
validate trước khi chuyển tiếp. `app/application/chunking.py` chỉ dành cho FAQ, policy hoặc
tài liệu dài khi được bổ sung sau này.
