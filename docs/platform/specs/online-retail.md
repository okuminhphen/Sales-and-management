# Spec · Kế thừa chức năng bán lẻ cho mọi cửa hàng

Cập nhật 2026-12-18 · Đề xuất P0 · PL-07, PL-09, PL-13, PL-15 · [PRD hiện tại](../../product/prd.md) · [Checkout mới](store-commerce.md)

## Phạm vi

Một tài khoản người bán có thể sở hữu nhiều shop. Mỗi shop có cùng bộ tính năng bán hàng online và quản trị hiện có, dù dùng mẫu thời trang & phụ kiện, điện tử, nội thất hay tổng hợp. Giao diện ngành chỉ điều khiển cách tìm, trưng bày và chọn hàng. Khả năng bán hàng do nền tảng cung cấp, quyền sử dụng phụ thuộc vai trò trong shop và trạng thái kết nối dịch vụ của shop đó.

## Ma trận chuyển đổi

| Phạm vi theo ID cũ | Cần giữ cho từng shop | Bài nghiệm thu |
| --- | --- | --- |
| C-01…03, A-01 | Đăng ký xác minh email, đăng nhập, đăng xuất, mật khẩu, tài khoản quản trị và hồ sơ mua hàng | Một account, hai hồ sơ khách độc lập. Người mua không được vào Studio của người bán. |
| C-05…07, A-03…04 | Trang chủ, banner, danh mục, tìm/lọc/sắp xếp, phân trang, ảnh, biến thể, tồn theo điểm nhận | Cùng SKU ở A và B cho đúng ảnh, giá, lựa chọn và tồn. Shop tổng hợp có lọc theo nhóm. |
| C-08…10, A-05 | Giỏ khách, gộp khi đăng nhập, voucher, checkout nhận tại shop, [quản lý mã giảm giá](../../../specs/040-shop-vouchers/spec.md) | Hai tab không trộn giỏ, hạn mức voucher hoặc chi nhánh. Chỉ người có quyền quản lý mã ở shop hoặc nền tảng được xem danh sách và ghi thay đổi. |
| C-12…14, A-06…07 | VNPay, trạng thái realtime, lịch sử, chi tiết đơn, xác nhận và hủy trong phạm vi quyền | Callback A không đổi đơn B. Nhân viên B không xem được phòng socket của A. |
| C-16…18 | Đánh giá, sửa/xóa của mình, yêu thích, lượt xem và thông báo | Không dùng thông tin khách A để hiển thị lượt thích, đánh giá hoặc thông báo của B. |
| C-19…20 | Chat tư vấn và gợi ý tương tự/cá nhân hóa trong shop | Cả tìm kiếm vector và phương án dự phòng chỉ trả sản phẩm shop hiện hành. Agent thiết kế dùng phiên riêng. |
| A-02, A-08…10 | Báo cáo, tồn, điều chỉnh, yêu cầu nhập, duyệt, điều chuyển và xử lý chênh lệch | Chuyển hàng giữa các chi nhánh cùng shop. Từ chối điều chuyển giữa hai shop kể cả cùng chủ. |
| A-11…13 | Chi nhánh, quản lý, nhân viên, cấp tài khoản, vai trò và thu hồi quyền | Owner A không được gán quyền cho nhân viên của B. Thu hồi quyền có hiệu lực cả trên socket. |

Các chức năng đang tắt, chưa có hoặc mới có một phần trong V2 cần được ghi đúng trạng thái. C-11 và COD cần hoàn thiện checkout giao tận nơi. C-04, C-15, C-21, A-14 chưa tự động được mở. PL-08 bổ sung bước bàn giao và xử lý hoàn ngoại lệ, chưa bao gồm toàn bộ đổi trả C-22. POS A-15 vẫn ngoài phạm vi. Kiểm thử hồi quy lần lượt trên bốn giải pháp trước khi xác nhận đã chuyển đủ chức năng.

## VNPay và tính độc lập của dữ liệu

- **BR-1** Chủ shop liên kết thông tin merchant của chính shop. Lưu tham chiếu bí mật có phiên bản ở phía server. Trạng thái chưa xác minh không cho mở thanh toán trực tuyến và không mượn cấu hình shop khác. Cấu hình được xác minh mới xuất hiện ở checkout. Mỗi shop có thể vận hành VNPay độc lập.
- **BR-2** Mỗi attempt chốt store_id, merchant_reference duy nhất, phương thức, số tiền và tham chiếu cấu hình tại thời điểm tạo. Khi nhận callback, tra attempt theo reference, xác minh chữ ký với đúng phiên bản, đối chiếu merchant, số tiền và đơn cùng shop trước khi thay đổi. Không tin shop, số tiền hoặc trạng thái do trình duyệt thông báo. Cấu hình đã xoay khóa vẫn phải đối soát được giao dịch cũ.
- **BR-3** Dedupe giao dịch và event theo shop, provider và mã ngoài. Luôn kiểm tra merchant và giao dịch khớp nhau. Checkout, callback, hoàn và thông báo phải chịu được trường hợp gửi lặp. Test hai shop cùng một mã ngoài, sai merchant, sai chữ ký, IPN sau khi gỡ shop và trạng thái chưa rõ.
- **BR-4** Tự nhận tiền tại điểm nhận là phương án bổ sung cần chốt riêng. Không bắt buộc mọi đơn online đi qua nhánh tiền mặt.

## Hoàn thành

Bằng chứng gồm kết quả test HTTP, kiểm tra cơ sở dữ liệu và trình duyệt với hai owner, hai shop cùng owner, account mua hàng chung và nhân viên bị thu hồi quyền. Kiểm cả bản xuất báo cáo, tệp ảnh, hàng đợi, sự kiện trả muộn và fallback AI. Demo tĩnh chỉ minh họa một phần luồng. Bất kỳ tính năng cũ đang hoạt động nào chưa tách được phải đóng trong thử kỹ thuật và được chuyển đổi xong trước khi mở rộng chính thức.
