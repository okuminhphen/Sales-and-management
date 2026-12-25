# Tasks: Tạo shop có sẵn danh mục theo ngành

**Input**: [spec.md](spec.md), [plan.md](plan.md), [data-model.md](data-model.md), [contracts/stores-http.md](contracts/stores-http.md)

Test viết trước và phải đỏ đúng lý do. `[P]` là làm song song được.

## Phase 1: Dữ liệu (chặn các phần sau)

- [x] T001 Test ràng buộc mới trong `apps/api/tests/integration/multiStoreSchema.test.ts`. Nâng cấp revision 6 lên 7 trên database có ba shop, kiểm bằng tay
- [x] T002 Migration 0010, model danh mục, DBML và hai manifest
- [x] T003 [P] Dữ liệu thử ở `apps/api/tests/` và `apps/ai-service/tests/` nêu biểu mẫu của danh mục

## Phase 2: User Story 1 và 2 - Tạo shop (P1)

- [x] T004 Test bốn giải pháp, sửa và xóa danh mục, nhóm con, hai shop trong `apps/api/tests/integration/storeCreate.test.ts`
- [x] T005 Test lệnh trùng đồng thời (S1), hai tài khoản giành địa chỉ, hỏng từng bước ghi (S4)
- [x] T006 Danh mục ban đầu và biểu mẫu của nhóm tự thêm trong module `catalog`
- [x] T007 Lệnh tạo shop ghi danh mục và trả địa chỉ trong `studio.repository.ts`

## Phase 3: User Story 3 - Danh sách shop (P2)

- [x] T008 Test danh sách khớp cổng quản trị, thu hồi quyền, người chỉ mua hàng
- [x] T009 Truy vấn danh sách kèm vai trò
- [x] T010 Test và giao diện Studio theo vai trò trong `apps/web`

## Phase 4: Hoàn tất

- [x] T011 Cố tình làm sai từng quy tắc mới và kiểm test bắt được
- [x] T012 Toàn bộ test API, web, AI, typecheck, build, kiểm liên kết tài liệu
- [x] T013 Cập nhật tài liệu sống, `CHANGELOG.md`, todo T10 và trạng thái spec
