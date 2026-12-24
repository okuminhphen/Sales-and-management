# Implementation Plan: AI chỉ dùng dữ liệu của một shop

**Branch**: `feat/store-scope-ai` | **Date**: 2026-12-24 | **Spec**: [spec.md](./spec.md)

## Summary

API xác định shop và gửi `storeId` khi gọi AI. AI bắt buộc có `storeId`, lọc trong PostgreSQL và trong Qdrant. Bộ lập chỉ mục đọc lại
sản phẩm theo shop, thông báo hỏng vào hàng cách ly. Không đổi schema PostgreSQL, API công khai hay giao diện.

## Technical Context

**Language/Version**: Python 3.12, TypeScript strict trên Node.js 24

**Primary Dependencies**: FastAPI, SQLAlchemy async, `qdrant-client`, `aio-pika`, scikit-learn; Express, axios

**Storage**: PostgreSQL 17 (chỉ đọc), Qdrant 1.19

**Testing**: pytest, Vitest, PostgreSQL thật trên database `_test`. Thử tay với Qdrant và RabbitMQ thật

**Target Platform**: Container Linux, phát triển trên Windows

**Project Type**: Dịch vụ trong monorepo (`apps/ai-service`, `apps/api`)

**Performance Goals**: Lọc shop dùng chỉ mục của Qdrant. Không thêm truy vấn cho mỗi câu hỏi

**Constraints**: Triển khai lần lượt được. Request body dùng chung giữa API và AI giữ nguyên

**Scale/Scope**: 3 endpoint nội bộ, 1 consumer, 1 lệnh đồng bộ

## Constitution Check

| Nguyên tắc | Trước thiết kế | Sau thiết kế |
| --- | --- | --- |
| I. Dữ liệu ở yên trong shop | Đạt, là mục tiêu của thay đổi | Đạt. `store_id` là tham số bắt buộc đầu tiên của repository và kho vector |
| II. Test viết trước | Đạt | Đạt |
| III. Tiền và kho luôn khớp | Không liên quan | Không liên quan |
| IV. Phụ thuộc hướng vào trong | Đạt | Đạt. Luật xử lý thông báo ở `application`, RabbitMQ ở `scripts` |
| V. An toàn theo mặc định | Đạt | Đạt. Thiếu shop thì từ chối hoặc cách ly |
| VI. Tài liệu đi cùng thay đổi | Đạt | Đạt. Tasks có mục cập nhật tài liệu |

## Project Structure

```text
apps/ai-service/app/api/routes.py                          storeId bắt buộc
apps/ai-service/app/application/{ports,recommendations,chat,product_mapper}.py
apps/ai-service/app/application/catalog_index.py           mới: kiểm thông báo, làm mới chỉ mục
apps/ai-service/app/infrastructure/{postgres_repository,qdrant_product_store}.py
apps/ai-service/app/scripts/{consume_catalog_events,sync_catalog}.py
apps/api/src/modules/chatbot/, apps/api/src/routes/api-v2.ts   xác định và gửi shop
```

**Structure Decision**: Giữ cấu trúc hiện có, thêm một file ở tầng `application` để kiểm được luật xử lý thông báo mà không cần RabbitMQ.

## Complexity Tracking

Không có vi phạm cần giải trình.
