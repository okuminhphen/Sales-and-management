# Quy trình đóng góp

Cập nhật: 2026-12-17.

## Nhánh và commit

- `main`: production. `develop`: tích hợp. Nhánh tính năng `feature/<mô-tả>`, sửa lỗi
  `fix/<mô-tả>`, tạo từ `develop`.
- Commit theo Conventional Commits: `feat:`, `fix:`, `refactor:`, `test:`, `docs:`, `chore:`.
- Mỗi commit một ý; không trộn refactor lớn với thay đổi hành vi.
- Release bằng tag `v*`; image pin theo tag/SHA, không dùng `latest`.

## Luồng một tính năng

1. PO cập nhật [PRD](../product/prd.md) (ID, ưu tiên).
2. Viết/sửa spec trong [`docs/specs/`](../specs/README.md); quyết định kiến trúc lớn viết ADR.
3. Code theo [kiến trúc backend](../architecture/backend.md#quy-tắc-khi-viết-code-mới) và
   [frontend](../architecture/frontend.md); test theo [chiến lược](../quality/testing-strategy.md).
4. Mở PR vào `develop`, mô tả: liên kết spec, thay đổi, cách kiểm thử, ảnh UI nếu có.
5. Merge khi CI xanh và có ít nhất một review.

## Definition of Done

- [ ] Hành vi khớp tiêu chí chấp nhận trong spec; spec được cập nhật nếu đổi.
- [ ] Test unit cho nhánh mới; integration nếu đụng transaction/khóa/phân quyền.
- [ ] `npm run typecheck`, `npm test`, `npm run build`; với AI: `ruff`, `mypy`, `pytest`.
- [ ] Không thêm `any`, `@ts-nocheck`, `console.log`; lỗi hạ tầng có `reportDependencyFailure`.
- [ ] Migration mới có manifest/checksum và được review riêng.
- [ ] Biến môi trường mới có trong `.env.example` và env schema.
- [ ] Không có secret/PII trong code, log, test fixture.

## Chạy local

Xem [README gốc](../../README.md#chạy-local). Windows có thể dùng `start-local.cmd`.
