# Quy trình đóng góp

Cập nhật: 2026-12-22. Nguyên tắc bắt buộc: [constitution](../../.specify/memory/constitution.md).

## Nhánh và commit

- `main`: production. `develop`: tích hợp. Nhánh tính năng `feat/<mô-tả>`, sửa lỗi
  `fix/<mô-tả>`, tài liệu `docs/<mô-tả>`, tạo từ `develop`.
- Commit theo Conventional Commits: `feat:`, `fix:`, `refactor:`, `test:`, `docs:`, `chore:`.
- Mỗi commit một ý; không trộn refactor lớn với thay đổi hành vi.
- Release bằng tag `v*`; image pin theo tag/SHA, không dùng `latest`. Xem [quy trình release](release.md).

## Luồng một tính năng

1. PO cập nhật [PRD](../product/prd.md) (ID, ưu tiên).
2. Tính năng nhiều bước: viết spec, plan và tasks trong `specs/NNN-ten/` theo [Spec Kit](spec-kit.md). Quyết định khó
   đảo ngược viết ADR.
3. Code theo [kiến trúc backend](../architecture/backend.md#quy-tắc-khi-viết-code-mới) và
   [frontend](../architecture/frontend.md); test theo [chiến lược](../quality/testing-strategy.md).
4. Cập nhật [`docs/specs/`](../specs/README.md) theo hành vi mới và thêm dòng vào [CHANGELOG](../../CHANGELOG.md).
5. Mở PR vào `develop`, điền đủ mẫu PR.
6. Merge khi CI xanh và chủ repository đồng ý.

## Definition of Done

- [ ] Hành vi khớp tiêu chí chấp nhận trong spec; spec được cập nhật nếu đổi.
- [ ] Test unit cho nhánh mới; integration nếu đụng transaction/khóa/phân quyền.
- [ ] Dữ liệu của shop được lọc theo `StoreScope` và có test hai shop.
- [ ] `npm run typecheck`, `npm test`, `npm run build`, `npm run docs:check`; với AI: `ruff`, `mypy`, `pytest`.
- [ ] Không thêm `any`, `@ts-nocheck`, `console.log`; lỗi hạ tầng có `reportDependencyFailure`.
- [ ] Migration mới có manifest/checksum và được review riêng.
- [ ] Biến môi trường mới có trong `.env.example` và env schema.
- [ ] Không có secret/PII trong code, log, test fixture.

## Chạy local

Xem [chạy và phát triển trên máy cá nhân](local-development.md). Windows có thể dùng `start-local.cmd`.
