# Spec: Tổ chức và quản trị

Cập nhật: 2026-12-17 · Trạng thái: Đã triển khai (trừ quản lý tài khoản khách) · PRD: A-02, A-11…A-14
Code: `modules/identity-access` (branch, employee, role), web `AdminPage`, `BranchManagerPage`, `RolePage`, `AdminAccountManagementPage`

## 1. Luật nghiệp vụ

- **BR-1 Chi nhánh**: tạo/sửa cần `branch.manage.global`; gán quản lý chi nhánh qua
  `PUT /branch/:branchId/manager`. Không có xóa chi nhánh (giữ toàn vẹn lịch sử đơn/kho).
  `GET /branch/pickup/read` công khai, liệt kê chi nhánh nhận hàng.
- **BR-2 Nhân viên**: tạo/sửa/xóa trong chi nhánh cần `employee.manage.branch` (hoặc `.global`);
  chuyển chi nhánh (`/transfer`) và cấp/sửa tài khoản đăng nhập (`/account`) là thao tác riêng.
- **BR-3 Vai trò**: CRUD role và gán permission cần `role.manage.global`; không sửa/xóa role hệ
  thống làm mất quyền của chính người đang thao tác.
- **BR-4 Dashboard**: doanh thu và phân bố trạng thái đơn trong phạm vi quyền đọc đơn.
- **BR-5** Quản lý tài khoản khách, chat nhân viên và xóa chi nhánh bị ẩn trên UI cho tới khi
  có policy V2; không hiển thị nút gọi endpoint không tồn tại.

## 2. API

`GET /branch/read`, `/branch/:branchId`, `/branch/pickup/read`, `POST /branch/create`,
`PUT /branch/update/:branchId`, `PUT /branch/:branchId/manager`,
`GET /employee/read/:branchId`, `POST /employee/create`, `PUT /employee/update/:employeeId`,
`PUT /employee/:employeeId/transfer`, `PUT /employee/:employeeId/account`, `DELETE /employee/delete/:employeeId`,
`GET /role/read`, `/role/permissions`, `POST /role/create`, `PUT /role/update/:roleId`, `DELETE /role/delete/:roleId`.

## 3. Tiêu chí chấp nhận

- Given quản lý chi nhánh A, when tạo nhân viên ở chi nhánh B, then 403.
- Given nhân viên được chuyển chi nhánh, then grant branch cũ không còn hiệu lực ở request kế tiếp.

## 4. Câu hỏi mở

Ma trận quyền mặc định cho các vai trò: xem [roles-and-permissions](../product/roles-and-permissions.md#ma-trận-đề-xuất-cần-chốt).
