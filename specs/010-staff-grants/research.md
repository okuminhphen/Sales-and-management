# Research: Chủ shop cấp quyền nhân viên

## R1. Vai trò gắn với chi nhánh của nhân viên

- **Decision**: Mỗi nhân viên giữ tối đa một vai trò, phạm vi chi nhánh, tại đúng chi nhánh trong hồ sơ. Body vẫn là danh sách `{roleCode, branchId}`.
- **Rationale**: Lệnh chuyển chi nhánh đã xóa quyền ở chi nhánh cũ, và khu quản trị chỉ làm việc với một chi nhánh. `branchId` trong body giúp phát hiện hồ sơ
  vừa bị chuyển. Muốn nới sau này thì không phải đổi hợp đồng.
- **Alternatives considered**: Phạm vi cả shop: bảng vai trò không có nhân viên nào làm việc cả shop, và quyền `.branch` ở phạm vi shop mở luôn việc duyệt yêu cầu
  hàng. Nhiều vai trò một người: bán hàng cộng kho đúng bằng quản lý chi nhánh.

## R2. Danh sách vai trò cố định

- **Decision**: Chỉ cấp `BRANCH_MANAGER`, `SALES_STAFF`, `INVENTORY_STAFF`. Danh sách và bộ quyền nằm trong code, cạnh bộ quyền của chủ shop.
- **Rationale**: Vai trò tự tạo dùng chung cả nền tảng và quản trị hệ thống sửa được bất cứ lúc nào. Cho chủ shop cấp vai trò đó là mở đường nâng quyền.
- **Alternatives considered**: Cấp mọi vai trò có quyền nằm trong quyền chủ shop: đúng lúc cấp nhưng sai sau khi vai trò được sửa.

## R3. Bộ quyền tối thiểu

- **Decision**: Seed gán quyền cho ba vai trò, theo [ma trận đề xuất](../../docs/product/roles-and-permissions.md), chỉ gồm quyền mà API đang kiểm.

  | Quyền | Quản lý chi nhánh | Bán hàng | Kho |
  | --- | :-: | :-: | :-: |
  | `branch.read`, `inventory.read.branch` | ✓ | ✓ | ✓ |
  | `order.read.branch`, `order.manage.branch` | ✓ | ✓ | |
  | `inventory.manage.branch` | ✓ | | ✓ |
  | `stock_request.read.branch`, `stock_request.manage.branch` | ✓ | | ✓ |
  | `transfer.read.branch`, `transfer.manage.branch` | ✓ | | ✓ |

- **Rationale**: Quyền chưa có nơi kiểm mà cấp trước thì tự mở ra khi tính năng đến, không ai xem lại. `employee.*` để lại vì hồ sơ nhân viên có lương và
  bảng vai trò của nền tảng không giao nhân sự cho quản lý chi nhánh.
- **Alternatives considered**: Áp cả ma trận: gồm bảy quyền chưa nơi nào kiểm.

## R4. Seed thay vì migration

- **Decision**: `db:seed` đặt đúng bộ quyền của ba vai trò, thêm phần thiếu và bỏ phần thừa. Schema giữ revision 6. API chỉ cho chọn vai trò đã có quyền trong database.
- **Rationale**: Vai trò và quyền do seed tạo, migration chạy trước đó nên chưa có gì để gán. Không route nào sửa được vai trò hệ thống, nên seed là nguồn duy nhất.
  Chưa có môi trường đang chạy cần nâng cấp tự động. Quên seed thì màn hình báo thiếu vai trò, không cấp một vai trò rỗng.
- **Alternatives considered**: Suy quyền từ code khi phân giải như chủ shop: bảng `role_permissions` và màn hình vai trò sẽ nói khác thực tế.

## R5. Gỡ liên kết thì xóa quyền

- **Decision**: Đổi hoặc gỡ tài khoản xóa mọi vai trò của tài khoản cũ trong shop, cùng transaction.
- **Rationale**: Vai trò còn lại không có hiệu lực vì không còn hồ sơ, nhưng nó chặn mọi lần liên kết lại (`account_roles_require_review`) và không route nào gỡ được.

## R6. Liên kết bằng email

- **Decision**: `PUT /employee/:employeeId/account` nhận thêm `{email}`. Chỉ khớp tài khoản đang hoạt động có email đã xác minh. `{accountId}` vẫn chạy.
- **Rationale**: Chủ shop biết email của nhân viên, không biết mã số. Bỏ qua email chưa xác minh để không ai giữ chỗ bằng email của người khác rồi nhận quyền.
  Câu trả lời không nêu email của tài khoản, nên thử mã số không lấy được email.
- **Alternatives considered**: Lời mời có xác nhận: an toàn hơn, nhưng cần email giao dịch, token và màn hình nhận lời mời. Để thành việc riêng.

## R7. Thứ tự khóa

- **Decision**: Khóa chi nhánh (`KEY SHARE`), rồi hồ sơ nhân viên (`UPDATE`), rồi các dòng vai trò.
- **Rationale**: Lệnh chuyển chi nhánh khóa chi nhánh trước hồ sơ. Cùng thứ tự thì hai lệnh không chờ vòng nhau, và lệnh đến sau thấy chi nhánh mới.
