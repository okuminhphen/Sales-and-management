# Vai trò và phân quyền

Cập nhật: 2026-12-24. Nguồn: `apps/api/src/database/v2/seed.ts`,
`modules/identity-access/application/access-context.ts`.

## Mô hình

- Một **account** có thể là khách (`customers`) và/hoặc nhân viên (`employees`).
- Account nhận **role grant** kèm **scope**: `global`, `store:<storeId>` hoặc `branch:<branchId>`.
- Quyền được phân giải trong một shop. Hồ sơ và grant của shop khác không được tính. Grant `global`
  chỉ có hiệu lực trong `happyshop`.
- Role gồm nhiều **permission** dạng `<tài nguyên>.<hành động>[.<phạm vi>]`.
- Mỗi request đọc lại grant từ database (`V2AccessContextReader`), không tin role trong JWT.
- Quyền `.branch` chỉ có hiệu lực trên chi nhánh của grant; quyền `.global` chỉ tính khi
  grant có scope global hoặc scope của chính shop đó.

## Vai trò hệ thống

| Code | Tên | Phạm vi điển hình |
| --- | --- | --- |
| `SUPER_ADMIN` | Quản trị hệ thống | global; seed cấp **toàn bộ** permission |
| `STORE_OWNER` | Chủ shop | store; suy từ `stores.owner_account_id`, không gán được trong màn hình Vai trò |
| `BRANCH_MANAGER` | Quản lý chi nhánh | branch |
| `SALES_STAFF` | Nhân viên bán hàng | branch |
| `INVENTORY_STAFF` | Nhân viên kho | branch |
| `CUSTOMER_SUPPORT` | Chăm sóc khách hàng | branch |
| `CUSTOMER` | Khách hàng | global; quyền "của chính mình" |

## Danh mục permission

| Nhóm | Permission |
| --- | --- |
| Tài khoản, vai trò | `account.read.global`, `account.manage.global`, `role.read.global`, `role.manage.global` |
| Chi nhánh, nhân viên | `branch.read`, `branch.manage.global`, `employee.read.branch`, `employee.manage.branch`, `employee.manage.global` |
| Catalog, voucher | `catalog.read`, `catalog.manage.global`, `voucher.read`, `voucher.manage.global` |
| Kho | `inventory.read.branch`, `inventory.manage.branch`, `stock_request.read.branch`, `stock_request.manage.branch`, `transfer.read.branch`, `transfer.manage.branch` |
| Đơn, giao hàng, trả hàng | `cart.manage.own`, `order.read.own`, `order.read.branch`, `order.read.global`, `order.manage.branch`, `order.manage.global`, `shipment.manage.branch`, `return.manage.branch`, `refund.approve.global` |
| Thanh toán | `payment.read.own`, `payment.read.branch`, `payment.read.global`, `payment.manage.global` |
| Giao tiếp | `conversation.read.own`, `conversation.manage.branch`, `notification.read.own` |
| Phân tích, audit | `report.read.branch`, `report.read.global`, `behavior.read.global`, `audit.read.global` |

## Quyền nhân viên đang có

`db:seed` đặt đúng bộ quyền này cho ba vai trò, theo `STAFF_ROLE_PERMISSIONS` trong `access-context.ts`. Vai trò hệ thống không
sửa được ở màn hình Vai trò, nên muốn đổi thì sửa danh sách đó và chạy lại seed. Chỉ gồm quyền mà API đang kiểm tra.
Chủ dự án duyệt ngày 2026-12-24.

| Permission | BRANCH_MANAGER | SALES_STAFF | INVENTORY_STAFF |
| --- | :-: | :-: | :-: |
| `branch.read`, `inventory.read.branch` | ✓ | ✓ | ✓ |
| `order.read.branch`, `order.manage.branch` | ✓ | ✓ |  |
| `report.read.branch` | ✓ |  |  |
| `inventory.manage.branch` | ✓ |  | ✓ |
| `stock_request.read.branch`, `stock_request.manage.branch` | ✓ |  | ✓ |
| `transfer.read.branch`, `transfer.manage.branch` | ✓ |  | ✓ |

Chủ shop cấp vai trò trong hồ sơ nhân viên ở khu quản trị. Mỗi nhân viên có tối đa một vai trò trong một shop, tại chi nhánh đang làm.
Quyền mất ngay khi thu hồi, gỡ hoặc đổi tài khoản, chuyển chi nhánh hoặc ngừng hoạt động hồ sơ.
[Spec](../../specs/010-staff-grants/spec.md), [lý do chọn](../../specs/010-staff-grants/research.md).

[Hộp thư của shop](../../specs/041-shop-inbox/spec.md) yêu cầu `conversation.manage.branch` trên toàn shop hoặc nền tảng trong ngữ cảnh hiện tại. Chủ shop có quyền này. Hội thoại chưa gắn chi nhánh nên vai trò chi nhánh nhận 403.

## Ma trận đề xuất (cần chốt)

Các dòng dưới đây chưa được cấp. Mỗi dòng cần PO duyệt, và phần lớn cần thêm API hoặc màn hình trước.

| Permission | BRANCH_MANAGER | SALES_STAFF | INVENTORY_STAFF | CUSTOMER_SUPPORT | CUSTOMER |
| --- | :-: | :-: | :-: | :-: | :-: |
| `catalog.read`, `voucher.read` | ✓ | ✓ | ✓ | ✓ | ✓ |
| `branch.read` | đã cấp | đã cấp | đã cấp | ✓ | ✓ |
| `employee.read.branch` | ✓ |  |  |  |  |
| `employee.manage.branch` | ✓ |  |  |  |  |
| `order.read.branch` | đã cấp | đã cấp |  | ✓ |  |
| `shipment.manage.branch` | ✓ | ✓ |  |  |  |
| `return.manage.branch` | ✓ |  |  | ✓ |  |
| `payment.read.branch` | ✓ | ✓ |  | ✓ |  |
| `conversation.manage.branch` | ✓ |  |  | ✓ |  |
| `cart.manage.own`, `order.read.own`, `payment.read.own`, `conversation.read.own`, `notification.read.own` |  |  |  |  | ✓ |

`employee.read.branch` và `employee.manage.branch` chưa cấp vì hồ sơ nhân viên có lương và quản lý chi nhánh chưa có màn hình cho việc này.

## Quy tắc khi thêm quyền mới

1. Thêm permission vào seed **và** migration dữ liệu nếu môi trường đã chạy.
2. Kiểm tra quyền ở tầng application (service), không chỉ ở route.
3. Viết test cho cả trường hợp bị từ chối (`forbidden`) và sai chi nhánh.
4. Nếu nhân viên cần quyền đó, thêm vào `STAFF_ROLE_PERMISSIONS` và menu của vai trò trong `adminNavigation.ts` cùng một PR.
