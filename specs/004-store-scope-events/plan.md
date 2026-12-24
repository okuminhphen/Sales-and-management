# Implementation Plan: Sự kiện và worker biết rõ shop

**Branch**: `feat/store-scope-events` | **Date**: 2026-12-24 | **Spec**: [spec.md](./spec.md)

## Summary

Outbox publisher đọc thêm `store_id`, đưa vào phần bao sự kiện, và chỉ phát loại đã có nơi nhận. Thêm test hai shop cho worker dọn ảnh.
Không đổi schema, HTTP hay giao diện.

## Technical Context

**Language/Version**: TypeScript strict trên Node.js 24 (tối thiểu 22)

**Primary Dependencies**: Sequelize, `pg`, `amqplib`

**Storage**: PostgreSQL 17, schema revision 5

**Testing**: Vitest, PostgreSQL thật trên database `_test`. Thử tay với RabbitMQ 4.3

**Target Platform**: Worker chạy trong container Linux, phát triển trên Windows

**Project Type**: Worker trong monorepo (`apps/api`)

**Performance Goals**: Không thêm truy vấn

**Constraints**: Bên nhận bản cũ vẫn đọc được. Giữ cơ chế lease và số lần thử

**Scale/Scope**: 1 worker, 1 repository

## Constitution Check

| Nguyên tắc | Trước thiết kế | Sau thiết kế |
| --- | --- | --- |
| I. Dữ liệu ở yên trong shop | Đạt, là mục tiêu của thay đổi | Đạt. Shop lấy từ bản ghi sự kiện |
| II. Test viết trước | Đạt | Đạt. Riêng US3 là test giữ hành vi đã đúng |
| III. Tiền và kho luôn khớp | Không liên quan | Đơn hàng vẫn ghi sự kiện trong cùng transaction |
| IV. Phụ thuộc hướng vào trong | Đạt | Đạt. Không thêm tầng |
| V. An toàn theo mặc định | Đạt | Đạt. Kiểm ảnh trên mọi shop trước khi xóa |
| VI. Tài liệu đi cùng thay đổi | Đạt | Đạt. Tasks có mục cập nhật tài liệu |

## Project Structure

```text
apps/api/src/modules/outbox/{application,persistence}/    kiểu sự kiện, câu lấy sự kiện, danh sách loại được phát
apps/api/tests/integration/storeScopeEvents.test.ts       test hai shop mới
apps/api/tests/unit/{outboxPublisherV2Worker,rabbitMqOutboxV2Publisher}.test.ts
```

**Structure Decision**: Giữ cấu trúc module hiện có.

## Complexity Tracking

Không có vi phạm cần giải trình.
