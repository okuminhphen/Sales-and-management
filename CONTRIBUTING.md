# Đóng góp cho HappyShop

1. Tạo nhánh từ `develop`: `feat/<mô-tả>`, `fix/<mô-tả>` hoặc `docs/<mô-tả>`.
2. Tính năng nhiều bước cần spec, plan và tasks trước khi code, theo [quy trình Spec Kit](docs/process/spec-kit.md). Sửa nhỏ không cần.
3. Viết test đỏ trước khi đổi hành vi, rồi sửa code tới khi xanh.
4. Chạy `npm run typecheck`, `npm test`, `npm run build` và `npm run docs:check`.
5. Commit theo Conventional Commits, mở PR vào `develop` và điền [mẫu PR](.github/PULL_REQUEST_TEMPLATE.md).

PR được merge khi CI xanh và chủ repository đồng ý. Đầy đủ quy tắc và Definition of Done nằm ở
[quy trình đóng góp](docs/process/contributing.md). Nguyên tắc bắt buộc nằm ở [constitution](.specify/memory/constitution.md).

Người mới bắt đầu từ [onboarding](docs/process/onboarding.md). Lỗ hổng bảo mật báo theo [SECURITY.md](SECURITY.md), không mở issue công khai.
