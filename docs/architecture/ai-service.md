# Kiến trúc AI Service (apps/ai-service)

Cập nhật: 2026-12-25. Chi tiết thư mục và thứ tự đọc code: [README AI service](../../apps/ai-service/README.md).
Contract agent: [docs/ai](../ai/) và `contracts/chatbot-agent.v1.json`.

## Vai trò

FastAPI private (không public ra Internet), chỉ API Node gọi. Cung cấp `/chat`,
`/recommend/{product_id}`, `/recommend-product-for-user`, `/health/live`,
`/internal/store-builder/intake`, `/internal/store-builder/propose`; cùng hai entry point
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

## Trợ lý dựng cửa hàng

- Hai đường `/internal/store-builder/*` đòi header `X-Service-Token` bằng `AI_INTERNAL_TOKEN`. Chưa đặt khóa thì chúng đóng.
- Mô hình không có công cụ nào. Nó nhận trang, mô tả của chủ shop, tên danh mục và tên hàng, rồi trả JSON theo [mẫu dùng chung](../../contracts/store-builder.v1.json).
- Đầu ra sai được sửa tối đa một lần, tổng thời gian 40 giây. API kiểm lại từ đầu trước khi lưu, nên dịch vụ này không phải chốt chặn duy nhất.
- Log chỉ có loại lượt, kết quả, thời gian và số token.

## Phạm vi shop

- Mọi endpoint nghiệp vụ bắt buộc có `storeId`, xem [hợp đồng](../../specs/005-store-scope-ai/contracts/ai-internal-http.md). Không có shop mặc định.
- Hàm đọc dữ liệu của repository và kho vector nhận `store_id` làm tham số đầu và lọc theo nó. Mỗi bảng trong câu SQL đều nêu shop,
  `tests/test_shop_in_every_statement.py` kiểm điều này.
- Qdrant dùng một collection. Mỗi điểm ghi `store_id`, có payload index loại tenant. Điểm cũ không ghi shop không bao giờ được trả về.
- Consumer không tin loại sự kiện. Nó đọc lại sản phẩm trong shop rồi ghi hoặc xóa, nên sự kiện trùng hay tới muộn đều an toàn.

Đây là ports-and-adapters chuẩn: application chỉ biết port, adapter thay được (test dùng fake).
Được kiểm tra tự động bởi `tests/test_architecture.py`.

## Nhận xét

| Điểm | Đề xuất |
| --- | --- |
| Đọc thẳng bảng PostgreSQL của API (`products`, `customer_product_stats`, `orders`…) | Dùng user PostgreSQL **chỉ-đọc** riêng; thêm contract test schema chạy trong CI của API khi migration đổi bảng này |
| Không có xác thực service-to-service, dựa vào network private | Trợ lý dựng cửa hàng đã dùng `AI_INTERNAL_TOKEN`. Áp cho chat và gợi ý sản phẩm |
| Mỗi request tải toàn bộ catalog + fit TF-IDF | Cache vectorizer/ma trận, làm mới theo event catalog hoặc TTL |
| `database_user` mặc định `postgres` | Bỏ mặc định, bắt buộc cấu hình ở production |

## Luồng RAG catalog

Mỗi sản phẩm ngắn được index thành một vector với `name + category + description`; không
chunk máy móc theo từng đoạn. Khi chat, AI kết hợp thứ hạng semantic Qdrant và lexical
TF-IDF (fallback khi Qdrant/embedding lỗi), đọc lại product từ PostgreSQL, rồi chỉ đưa tối đa
`RAG_PRODUCT_LIMIT` product và `RAG_DESCRIPTION_CHAR_LIMIT` ký tự mô tả/product vào Gemini.
Các bước này đều nằm trong một shop. Client có thể gửi tối đa 6 lượt lịch sử `{ role: "user" | "assistant", content }`; API
validate trước khi chuyển tiếp. `app/application/chunking.py` chỉ dành cho FAQ, policy hoặc
tài liệu dài khi được bổ sung sau này.
