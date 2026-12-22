# Quy trình Spec Kit

Cập nhật: 2026-12-22. Phiên bản đang dùng: [Spec Kit v1.5.1](https://github.com/github/spec-kit/releases/tag/v1.5.1).

Dùng cho tính năng nhiều bước hoặc đụng tới dữ liệu, quyền và tiền. Sửa lỗi nhỏ, đổi câu chữ hoặc nâng dependency không cần.

## Các bước

| Bước | Lệnh trong Claude Code | Kết quả | Dừng lại khi |
| --- | --- | --- | --- |
| 1. Mô tả | `/speckit-specify` | `spec.md`: ai cần gì, tiêu chí đo được | Còn câu hỏi chưa rõ, dùng `/speckit-clarify` |
| 2. Lập kế hoạch | `/speckit-plan` | `plan.md`, `research.md`, `data-model.md`, `contracts/`, `quickstart.md` | Vi phạm [constitution](../../.specify/memory/constitution.md) mà chưa có lý do |
| 3. Chia việc | `/speckit-tasks` | `tasks.md` theo từng câu chuyện người dùng, test đứng trước code | Có yêu cầu chưa thành việc, dùng `/speckit-analyze` |
| 4. Làm | `/speckit-implement` | Code, test và các ô trong `tasks.md` được đánh dấu | Test đỏ sai lý do hoặc spec cần đổi |
| 5. Đóng | Làm tay | Tài liệu sống được cập nhật, `spec.md` ghi trạng thái `Implemented` | Hành vi trong `docs/specs/` chưa khớp code |

Lệnh nằm trong `.claude/skills/`, mẫu nằm trong `.specify/templates/`. Không dùng Claude Code thì viết các file theo mẫu, thứ tự không đổi.
Ví dụ đầy đủ: [001-store-scope-orders](../../specs/001-store-scope-orders/spec.md).

## Mỗi loại tài liệu nằm ở đâu

| Nơi | Trả lời câu hỏi | Khi nào sửa |
| --- | --- | --- |
| `specs/NNN-ten/` | Lần thay đổi này làm gì và vì sao | Trong lúc làm. Sau khi merge thì giữ nguyên làm lịch sử |
| [`docs/specs/`](../specs/README.md) | Hệ thống đang chạy thế nào | Mỗi khi hành vi đổi, trong cùng PR |
| [`docs/platform/specs/`](../platform/README.md) | Nền tảng nhiều shop dự định thế nào | Khi thiết kế đổi. Phần đã làm chuyển sang `docs/specs/` |
| [`docs/platform/todo.md`](../platform/todo.md) | Mốc lớn đã tới đâu | Khi xong một mục T |
| [`docs/adr/`](../adr/) | Vì sao chọn hướng khó đảo ngược này | Thêm ADR mới, không sửa quyết định cũ |
| `tasks/` | Kế hoạch trước khi có Spec Kit | Chỉ đọc, trừ [`followups.md`](../../tasks/followups.md) |

Mã `T001` trong `specs/*/tasks.md` chỉ có nghĩa trong thư mục đó. Mã `T07c` thuộc kế hoạch nền tảng.

## Đặt tên và phiên bản

- Thư mục spec đánh số tăng dần, ba chữ số, tên tiếng Anh ngắn: `002-payment-scope`.
- Một spec thường ứng với một nhánh và một PR. Việc lớn hơn thì tách spec.
- `.specify/feature.json` trỏ tới spec đang làm trên máy bạn và không đưa vào Git.
- Khi nâng Spec Kit, làm trong PR riêng và kiểm lại phần đã sửa trong `.specify/memory/`.
