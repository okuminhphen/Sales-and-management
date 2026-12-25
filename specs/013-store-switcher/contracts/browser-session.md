# Contract: Phiên và địa chỉ khi chuyển shop

Không có route API mới. Mọi khóa dưới đây nằm trong `sessionStorage`, theo từng tab.

## Địa chỉ

| Địa chỉ | Vai trò |
| --- | --- |
| `/studio` | Danh sách cửa hàng và form tạo, dùng phiên khách của HappyShop |
| `/studio/{storeId}` | Bản nháp, chỉ chủ shop |
| `/stores/{storeId}/admin` | Khu quản trị của shop. HappyShop là `/admin` |

`/studio` chỉ có khi bật `VITE_STORE_STUDIO_ENABLED`. Khi tắt, khu quản trị không có liên kết Đổi cửa hàng.

## Mở shop từ danh sách

1. `GET /api/v1/stores/{storeId}/profile` với `Authorization: Bearer <token của danh sách>`.
2. Nhận 200: `DT` có `accountId`, `employeeId`, `roles`. Vai trò dùng là `STORE_OWNER`, hoặc vai trò nội bộ đầu tiên, như khi đăng nhập.
3. Ghi `adminInfo` và `adminToken` của đúng shop đó, rồi tải trang quản trị. `adminToken` là chính token ở bước 1, hết hạn cùng lúc.

| Câu trả lời | Web làm |
| --- | --- |
| 401 | Đọc lại `GET /me/stores`. Shop không còn trong danh sách thì báo mất quyền |
| Lỗi khác, mất mạng, nội dung sai | Báo chưa mở được, không ghi gì |

## Khóa lưu trữ

| Khóa | Nội dung | Xóa khi |
| --- | --- | --- |
| `token`, `user`, `role`, `userId` | Phiên khách của HappyShop, dùng cho danh sách | Đăng xuất hoặc 401 |
| `adminToken`, `adminInfo` | Phiên quản trị HappyShop | Đăng xuất hoặc 401 |
| `store:{storeId}:adminToken`, `store:{storeId}:adminInfo` | Phiên quản trị của shop | Đăng xuất hoặc 401 ở shop đó |
| `store-create:{accountId}` | `{name, slug?, industryCode, sent?: {payload, key}}` của form tạo | Tạo xong |

Câu mô tả gửi cho trợ lý không nằm trong khóa nào.

## Đăng xuất

Hai phiên có cùng token là một lần đăng nhập. Bấm Đăng xuất ở trang khách hoặc ở khu quản trị thì xóa mọi phiên trong bảng trên có token đó. Phiên có token khác giữ
nguyên. 401 ở khu quản trị chỉ xóa phiên của shop đó, vì có thể người dùng chỉ mất vai trò ở đó.

## Quay lại sau đăng nhập

- Trang khách: `customerReturnPath` nhận `/studio` và `/studio/{số}`.
- Khu quản trị: chỉ nhận `/admin`, `/admin?tab={tên màn hình}` và `/admin/stock-request`. Giá trị khác thì về `/admin`.
