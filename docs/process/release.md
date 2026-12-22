# Quy trình release

Cập nhật: 2026-12-22. Chưa có bản phát hành nào. Tài liệu này là cách làm cho lần đầu và các lần sau.

## Đánh số

Semantic Versioning với tag `vMAJOR.MINOR.PATCH`. Bốn package đang ghi `2.0.0`.

| Tăng | Khi |
| --- | --- |
| MAJOR | Đổi hợp đồng HTTP theo cách client cũ không chạy được, hoặc cần thao tác tay khi nâng cấp |
| MINOR | Thêm tính năng hoặc migration tương thích ngược |
| PATCH | Sửa lỗi, không đổi hợp đồng và schema |

## Các bước

1. Tạo nhánh `release/vX.Y.Z` từ `develop`. Từ lúc này chỉ nhận sửa lỗi.
2. Trong `CHANGELOG.md`, đổi mục `Unreleased` thành phiên bản và ngày, rồi thêm mục `Unreleased` trống.
3. Cập nhật `version` trong `package.json` gốc, `apps/api`, `apps/web` và `apps/ai-service/pyproject.toml`.
4. Làm hết [checklist trước release](../operations/runbook.md#trước-mỗi-release) và [checklist bảo mật](../quality/security.md#checklist-release).
5. Mở PR vào `main`. Merge khi CI xanh và chủ repository đồng ý.
6. Gắn tag `vX.Y.Z` trên `main`. Workflow `release-images` dựng và đẩy ba image lên GHCR.
7. Triển khai theo [thứ tự release](../operations/deployment.md#thứ-tự-release), rồi smoke test.
8. Merge `main` về `develop`.

## Hotfix

Tạo `fix/<mô-tả>` từ `main`, thêm test tái hiện lỗi, tăng PATCH, rồi đi tiếp từ bước 4. Luôn đưa bản sửa về `develop`.

## Khi release hỏng

Theo [rollback](../operations/runbook.md#rollback). Migration chỉ đi tới, nên quay lại image cũ chỉ an toàn khi migration tương thích ngược.
Không ghi đè hoặc dùng lại tag đã đẩy. Phát hành PATCH mới.
