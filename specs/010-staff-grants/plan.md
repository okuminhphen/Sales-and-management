# Implementation Plan: Chủ shop cấp quyền nhân viên

**Branch**: `feat/staff-grants` | **Date**: 2026-12-24 | **Spec**: [spec.md](./spec.md)

## Summary

Thêm đọc và thay quyền vào phần phân công nhân viên đang có, chạy trong bộ route chung nên shop nào cũng dùng được. Seed gán bộ quyền tối thiểu cho ba vai trò.
Web thêm chọn vai trò trong hồ sơ nhân viên, liên kết tài khoản bằng email, và mở menu cho nhân viên bán hàng và kho. Không đổi schema.

## Technical Context

**Language/Version**: TypeScript strict trên Node.js 24, React 19

**Primary Dependencies**: Express, Sequelize, Zod, Redux Toolkit, axios

**Storage**: PostgreSQL 17, bảng `account_roles` và `role_permissions` đang có

**Testing**: Vitest với API và PostgreSQL thật cho hai shop, Testing Library cho web. Thử tay trên trình duyệt với hai shop

**Target Platform**: Container Linux, trình duyệt

**Project Type**: `apps/api`, `apps/web` trong monorepo

**Performance Goals**: Không thêm lượt đọc nào khi phân giải quyền

**Constraints**: Web cũ vẫn liên kết được bằng `accountId`. API mới chạy được khi database chưa seed lại

**Scale/Scope**: Khoảng 7 file API, 10 file web

## Constitution Check

| Nguyên tắc | Trước thiết kế | Sau thiết kế |
| --- | --- | --- |
| I. Dữ liệu ở yên trong shop | Đạt | Đạt. Hồ sơ, chi nhánh và vai trò đều lọc theo shop của địa chỉ |
| II. Test viết trước | Đạt | Đạt |
| III. Tiền và kho luôn khớp | Đạt | Đạt. Không đổi luồng tiền và kho |
| IV. Phụ thuộc hướng vào trong | Đạt | Đạt. Quy tắc ở application, SQL ở persistence |
| V. An toàn theo mặc định | Đạt | Đạt. Vai trò cố định, quyền tối thiểu, chưa liên kết thì không cấp |
| VI. Tài liệu đi cùng thay đổi | Đạt | Đạt. Tasks có mục cập nhật tài liệu |

## Project Structure

```text
apps/api/src/modules/identity-access/application/  vai trò cấp được, bộ quyền, đọc và thay quyền
apps/api/src/modules/identity-access/persistence/  khóa, thay dòng vai trò, dọn khi đổi tài khoản
apps/api/src/modules/identity-access/interfaces/   hai route và body liên kết bằng email
apps/api/src/database/v2/seed.ts                   bộ quyền của ba vai trò
apps/web/src/components/admin/                     chọn vai trò trong hồ sơ nhân viên
apps/web/src/components/AdminShell/                menu theo vai trò
apps/web/src/services/employeeService.ts           gọi và kiểm dữ liệu trả về
```

**Structure Decision**: Không có `data-model.md` vì schema giữ nguyên. Dữ liệu trao đổi nằm trong [hợp đồng](contracts/staff-grants.md).

## Complexity Tracking

Không có vi phạm cần giải trình.
