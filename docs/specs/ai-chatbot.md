# Spec: Chatbot AI và gợi ý sản phẩm

Cập nhật: 2026-12-24 · Trạng thái: Đã triển khai · PRD: C-19, C-20
Code: `apps/ai-service`, API `modules/chatbot`, contract `contracts/chatbot-agent.v1.json`, tài liệu [docs/ai](../ai/)

## 1. Mục tiêu

Khách hỏi bằng ngôn ngữ tự nhiên ("áo dưới 300k", "váy đi tiệc") và nhận câu trả lời kèm sản
phẩm có thật trong catalog; không bịa sản phẩm.

## 2. Luồng

```text
Web ─POST /api/v1/bot/chat─> API (validate, rate limit Redis, X-Request-ID, timeout)
     ─POST /chat?storeId=─> AI FastAPI ─> Qdrant (semantic) + TF-IDF (lexical fallback)
                               ─> đọc lại product từ PostgreSQL ─> Gemini ─> trả lời + sản phẩm
```

## 3. Luật nghiệp vụ

- **BR-1** Trình duyệt chỉ gọi API; không gọi trực tiếp FastAPI/Gemini/Qdrant.
- **BR-2** Request: `message` + tối đa 6 lượt `history` `{role: user|assistant, content}`; API
  validate trước khi chuyển tiếp.
- **BR-3** Mỗi lượt đưa tối đa `RAG_PRODUCT_LIMIT` (8) sản phẩm, mỗi mô tả tối đa
  `RAG_DESCRIPTION_CHAR_LIMIT` (400) ký tự vào prompt; output tối đa `CHAT_MAX_OUTPUT_TOKENS`.
- **BR-4** Chỉ sản phẩm `active` có biến thể `active` được gợi ý; URL ảnh phải là http(s) công khai.
- **BR-5** Không cấu hình Gemini thì vẫn chạy bằng TF-IDF fallback.
- **BR-6** Gợi ý tương tự: `GET /product/recommend/:productId` (công khai). Cá nhân hóa:
  `GET /recommend-product` (đăng nhập), dùng tín hiệu xem/thích/giỏ/mua của account.
- **BR-7** Index: API ghi outbox `catalog.product.*` → worker publish RabbitMQ → `ai-catalog-indexer`
  đọc lại sản phẩm trong shop của sự kiện: còn bán thì upsert, không thì delete vector Qdrant. Sự kiện hỏng hoặc thiếu
  shop vào `ai.catalog-indexer.quarantine`. Qdrant là read-model, dựng lại được từ PostgreSQL bằng
  `sales-ai-sync-catalog`.
- **BR-8** Chat public rate limit `CHAT_RATE_LIMIT_MAX`/`CHAT_RATE_LIMIT_WINDOW_SECONDS`.
- **BR-9** Mọi lời gọi AI nêu shop, do API xác định. Sản phẩm, hành vi khách, TF-IDF và Qdrant chỉ trong shop đó. Shop lấy
  từ địa chỉ trang, không nêu shop là `happyshop`. Xem [spec](../../specs/005-store-scope-ai/spec.md).
- **BR-10** Trợ lý tự giới thiệu bằng tên shop, đọc từ PostgreSQL ở mỗi lượt. Tên do chủ shop đặt nên được đặt trong ngoặc kép và thoát ký tự
  trước khi vào lời dẫn. Shop không tồn tại trả 404.

## 4. Tiêu chí chấp nhận

- Given hai shop bán hàng giống nhau, when chat ở một shop, then chỉ thấy sản phẩm của shop đó.
- Given Qdrant down, when chat, then vẫn trả lời bằng TF-IDF.
- Given AI quá `AI_SERVICE_TIMEOUT_MS`, then API trả lỗi chuẩn, không treo request.
- Given câu hỏi không có sản phẩm phù hợp, then bot nói không tìm thấy, không bịa tên sản phẩm.
- Bộ case đánh giá: `knowledge/chatbot/eval/cases.jsonl`.

## 5. Hạn chế hiện tại

- Mỗi request tải toàn bộ catalog và fit lại TF-IDF: ổn với vài nghìn sản phẩm, cần cache
  vectorizer khi catalog lớn.
- AI dùng chung user PostgreSQL với API; nên tách user chỉ-đọc.
