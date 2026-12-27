# Contract: Phiên và địa chỉ khi chuyển shop

Mọi khóa dưới đây nằm trong `sessionStorage`, theo từng tab.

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
3. Ghi `adminInfo` và `adminToken` của đúng shop đó, rồi tải trang quản trị. `adminToken` lấy từ phiên hiện tại của danh sách. Nếu cần, danh sách gia hạn trước khi kiểm tra quyền ở shop đích.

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

Nhận diện một lần đăng nhập bằng `sid`, dùng chính chuỗi token cho JWT cũ hoặc không đọc được. Đăng xuất chủ động gửi `POST /logout` rồi xóa các bản sao cùng lần đăng nhập trong tab. Gia hạn trả 401 chỉ kết thúc phiên ở shop và vai trò đã gọi. Các lần đăng nhập khác giữ nguyên.

## Gia hạn

- Từ phút thứ 10 sau khi nhận token, web gọi `POST /renew` cho khách hoặc `POST /admin/renew` cho quản trị trước yêu cầu tiếp theo. Dùng thời lượng `exp - iat` và thời gian nhận lưu ở `session:receipt:{sid}` để không phụ thuộc chênh lệch giờ máy chủ. Không gia hạn định kỳ.
- Các yêu cầu cùng `sid` chờ chung. Khi nhận 401, gia hạn rồi gửi lại đúng một lần. Giữ nguyên nội dung, khóa chống trùng, tín hiệu hủy và thời hạn. Không can thiệp thông tin xác thực tự đặt, đăng nhập, đăng ký, đăng xuất hoặc yêu cầu gia hạn.
- Trước khi gửi lại, thay mọi token cùng `sid` trong các khóa trên, các khóa `shop:{slug}:`, dữ liệu `user`, `adminInfo` và Redux. Không đổi khóa dựng trang. Bỏ kết quả muộn nếu phiên đã đổi. Tab xem thử chỉ mượn phiên.
- Khi mất mạng, 429 hoặc 503, tiếp tục dùng token còn hạn. Nếu đã hết hạn thì giữ form và báo thử lại. Chat đọc token hiện tại khi nối lại, chỉ tự gia hạn sau thao tác trong 2 giờ gần nhất. Nếu thất bại thì hiện nút thử lại.
- [Quyết định và giới hạn](../../../docs/adr/0008-session-renewal.md) áp dụng chung cho mọi shop.

## Quay lại sau đăng nhập

- Trang khách: `customerReturnPath` nhận `/studio` và `/studio/{số}`.
- Khu quản trị: chỉ nhận `/admin`, `/admin?tab={tên màn hình}` và `/admin/stock-request`. Giá trị khác thì về `/admin`.
