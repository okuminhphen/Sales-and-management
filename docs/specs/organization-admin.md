# Spec: Tổ chức và quản trị

Cập nhật: 2026-12-26 · Trạng thái: Đã triển khai (trừ quản lý tài khoản khách) · PRD: A-02, A-11…A-14
Code: `modules/identity-access` (branch, employee, role), web `AdminPage`, `BranchManagerPage`, `RolePage`, `AdminAccountManagementPage`

## 1. Luật nghiệp vụ

- **BR-1 Chi nhánh**: tạo/sửa cần `branch.manage.global`; gán quản lý chi nhánh qua
  `PUT /branch/:branchId/manager`. Không có xóa chi nhánh (giữ toàn vẹn lịch sử đơn/kho).
  `GET /branch/pickup/read` công khai, liệt kê chi nhánh nhận hàng.
- **BR-2 Nhân viên**: tạo/sửa/xóa trong chi nhánh cần `employee.manage.branch` (hoặc `.global`);
  chuyển chi nhánh (`/transfer`) và liên kết tài khoản đăng nhập (`/account`) là thao tác riêng. Liên kết bằng email đã xác minh.
- **BR-2b Quyền nhân viên**: chủ shop chọn một vai trò cho nhân viên tại chi nhánh đang làm (`/staff/:employeeId/grants`).
  Gỡ hoặc đổi tài khoản, chuyển chi nhánh và ngừng hoạt động hồ sơ đều thu hồi vai trò. [Spec](../../specs/010-staff-grants/spec.md).
- **BR-3 Vai trò**: CRUD role và gán permission cần `role.manage.global`; không sửa/xóa role hệ
  thống làm mất quyền của chính người đang thao tác.
- **BR-4 Báo cáo bán hàng**: cần `report.read.branch` hoặc `report.read.global`. Chủ shop xem cả shop hoặc một chi nhánh,
  quản lý chi nhánh chỉ xem chi nhánh mình. Nhân viên bán hàng và kho không xem được doanh số.
  Doanh số là tổng tiền các đơn đã giao, tính theo ngày giao và giờ Việt Nam. Tiền hoàn là cột riêng theo ngày hoàn,
  không trừ vào doanh số. Không số nào là lợi nhuận.
- **BR-4a Tổng quan**: dùng cùng số của báo cáo, so tháng này với tháng trước, kèm số đơn cần xử lý theo từng lý do.
- **BR-5** Quản lý tài khoản khách, chat nhân viên và xóa chi nhánh bị ẩn trên UI cho tới khi
  có policy V2; không hiển thị nút gọi endpoint không tồn tại.

## 2. API

`GET /branch/read`, `/branch/:branchId`, `/branch/pickup/read`, `POST /branch/create`,
`PUT /branch/update/:branchId`, `PUT /branch/:branchId/manager`,
`GET /employee/read/:branchId`, `POST /employee/create`, `PUT /employee/update/:employeeId`,
`PUT /employee/:employeeId/transfer`, `PUT /employee/:employeeId/account`, `DELETE /employee/delete/:employeeId`,
`GET` và `PUT /staff/:employeeId/grants`,
`GET /reports/sales?from=&to=&by=day|month&branchId=` (`to` không tính),
`GET /role/read`, `/role/permissions`, `POST /role/create`, `PUT /role/update/:roleId`, `DELETE /role/delete/:roleId`.

## 3. Tiêu chí chấp nhận

- Given quản lý chi nhánh A, when tạo nhân viên ở chi nhánh B, then 403.
- Given chủ shop cấp vai trò bán hàng cho nhân viên, then nhân viên vào được khu quản trị và chỉ thấy tồn kho và đơn của chi nhánh mình.
- Given đơn đặt tháng trước và giao tháng này, then doanh số nằm ở tháng này.
- Given nhân viên của shop khác, when chủ shop xem hoặc cấp quyền, then 404 như nhân viên không tồn tại.
- Given nhân viên được chuyển chi nhánh, then grant branch cũ không còn hiệu lực ở request kế tiếp.

## 4. Câu hỏi mở

Các quyền chưa cấp cho nhân viên: xem [roles-and-permissions](../product/roles-and-permissions.md#ma-trận-đề-xuất-cần-chốt).
