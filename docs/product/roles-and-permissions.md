# Vai trò và phân quyền

Cập nhật: 2026-12-22. Nguồn: `apps/api/src/database/v2/seed.ts`,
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
| Phân tích, audit | `behavior.read.global`, `audit.read.global` |

## Ma trận đề xuất (cần chốt)

Hiện seed **không** cấp permission cho các vai trò ngoài `SUPER_ADMIN`; quản trị phải gán
thủ công qua màn hình Vai trò. Bảng dưới là đề xuất để đưa vào seed sau khi PO duyệt.

| Permission | BRANCH_MANAGER | SALES_STAFF | INVENTORY_STAFF | CUSTOMER_SUPPORT | CUSTOMER |
| --- | :-: | :-: | :-: | :-: | :-: |
| `branch.read`, `catalog.read`, `voucher.read` | ✓ | ✓ | ✓ | ✓ | ✓ |
| `employee.read.branch` | ✓ |  |  |  |  |
| `employee.manage.branch` | ✓ |  |  |  |  |
| `inventory.read.branch` | ✓ | ✓ | ✓ |  |  |
| `inventory.manage.branch` | ✓ |  | ✓ |  |  |
| `stock_request.read.branch` / `.manage.branch` | ✓ / ✓ |  | ✓ / ✓ |  |  |
| `transfer.read.branch` / `.manage.branch` | ✓ / ✓ |  | ✓ / ✓ |  |  |
| `order.read.branch` / `.manage.branch` | ✓ / ✓ | ✓ / ✓ |  | ✓ / – |  |
| `shipment.manage.branch` | ✓ | ✓ |  |  |  |
| `return.manage.branch` | ✓ |  |  | ✓ |  |
| `payment.read.branch` | ✓ | ✓ |  | ✓ |  |
| `conversation.manage.branch` | ✓ |  |  | ✓ |  |
| `cart.manage.own`, `order.read.own`, `payment.read.own`, `conversation.read.own`, `notification.read.own` |  |  |  |  | ✓ |

## Quy tắc khi thêm quyền mới

1. Thêm permission vào seed **và** migration dữ liệu nếu môi trường đã chạy.
2. Kiểm tra quyền ở tầng application (service), không chỉ ở route.
3. Viết test cho cả trường hợp bị từ chối (`forbidden`) và sai chi nhánh.
