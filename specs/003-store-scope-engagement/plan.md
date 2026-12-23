# Implementation Plan: Đánh giá, yêu thích, hội thoại và thông báo tách theo từng shop

**Branch**: `feat/store-scope-engagement` | **Date**: 2026-12-23 | **Spec**: [spec.md](./spec.md)

## Summary

Truyền `StoreScope` vào chín repository của `communication-ai` và `review`. Route đánh giá công khai lấy shop bằng
`createLegacyStoreScope`. Không đổi schema, HTTP hay giao diện.

## Technical Context

**Language/Version**: TypeScript strict trên Node.js 24 (tối thiểu 22)

**Primary Dependencies**: Express, Sequelize, `pg`, Zod

**Storage**: PostgreSQL 17, schema revision 5 (migration 0008)

**Testing**: Vitest, Supertest, PostgreSQL thật trên database `_test`

**Target Platform**: API chạy trong container Linux, phát triển trên Windows

**Project Type**: Web service trong monorepo (`apps/api`)

**Performance Goals**: Không thêm truy vấn, trừ một lần tra shop đầu tiên của route công khai

**Constraints**: Giữ nguyên HTTP contract, thứ tự khóa và cách chống gửi trùng

**Scale/Scope**: 9 repository, 9 service, 1 route công khai

## Constitution Check

| Nguyên tắc | Trước thiết kế | Sau thiết kế |
| --- | --- | --- |
| I. Dữ liệu ở yên trong shop | Đạt, là mục tiêu của thay đổi | Đạt. Tra shop lỗi thì route công khai trả 503 |
| II. Test viết trước | Đạt | Đạt. Test hai shop chạy đỏ trước khi sửa |
| III. Tiền và kho luôn khớp | Không liên quan | Không liên quan. Vẫn giữ transaction và chống gửi trùng |
| IV. Phụ thuộc hướng vào trong | Đạt | Đạt. Không thêm tầng |
| V. An toàn theo mặc định | Đạt | Đạt. Không trả nội dung chat hay thông báo của shop khác |
| VI. Tài liệu đi cùng thay đổi | Đạt | Đạt. Tasks có mục cập nhật tài liệu |

## Project Structure

```text
apps/api/src/
├── modules/communication-ai/{application,persistence}/   hành vi, yêu thích, hội thoại, tin nhắn, thông báo
├── modules/review/{application,persistence,interfaces}/  đánh giá
└── routes/catalog-commerce-v2.ts                         nối shop vào route đánh giá
apps/api/tests/
├── integration/storeScopeEngagement.test.ts              test hai shop mới
└── {unit,integration}/                                   test cũ đổi theo chữ ký
```

**Structure Decision**: Giữ cấu trúc module hiện có.

## Complexity Tracking

Không có vi phạm cần giải trình.
