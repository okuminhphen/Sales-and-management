# Tasks: Trợ lý dựng cửa hàng, phần máy chủ

**Input**: [spec.md](spec.md), [plan.md](plan.md), [hợp đồng](contracts/store-assistant-http.md)

**Tests**: Bắt buộc và viết trước, theo nguyên tắc II.

- [x] T001 [US3] Mẫu dùng chung và bộ kiểm ở API, dịch vụ AI
- [x] T002 [US1] Dịch vụ AI: tiếp nhận, đề xuất, sửa một lần, khóa dịch vụ
- [x] T003 [US2] Migration 0016 và schema revision 13
- [x] T004 [US1] `POST /store-intake`
- [x] T005 [US2] Phiên, lượt, hủy, bỏ, hạn mức, chống trùng
- [x] T006 [US3] Worker: lấy lượt, gọi AI, kiểm, lưu, quá hạn, dọn phiên cũ
- [x] T007 [US1] Form tạo shop dùng gợi ý của AI, tự lùi về mẫu có sẵn
- [x] T008 Cấu hình Compose, tài liệu, kiểm toàn bộ

## Dependencies & Execution Order

- T001 trước T002, T005 và T006. T003 trước T005. T008 làm sau cùng.
