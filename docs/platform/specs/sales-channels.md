# Spec sơ bộ · Kênh bán thứ hai

Cập nhật 2026-12-18 · Đề xuất P1 · PL-11 · Module `sales-channels`

## Kết quả mong muốn

Chủ shop chọn một số SKU để bán trên một kênh ngoài và theo dõi các đơn từ kênh đó trong trang quản trị. Chọn **một** đối tác sau khi xác nhận nhu cầu, khả năng tích hợp, quyền truy cập, cách tính phí và quy trình vận chuyển. Shopee và TikTok Shop là ví dụ cần đánh giá. Chưa giả định bất kỳ quyền API hoặc tính năng cụ thể nào của đối tác.

## Thiết kế và luật thử nghiệm

1. **BR-1** Chỉ owner kết nối. Trạng thái `pending → active → paused | disconnected`. Lưu mã tham chiếu bí mật theo shop, không lưu khóa thô trong cấu hình trang. Xác minh nguồn và tài khoản ngoài trước khi nhận sự kiện.
2. **BR-2** Ánh xạ từng SKU và chi nhánh với listing ngoài, cho phép xem sai khác trước khi đăng. Website tiếp tục dùng mẫu của shop. Kênh ngoài dùng định dạng của chính kênh đó. Không tự động sao chép giao diện.
3. **BR-3** Giữ hạn mức tồn riêng cho kênh thí điểm, trừ phần đã phân bổ khỏi tồn có thể bán trên web. Chuyển hạn mức thành giữ đơn theo giao dịch. Nếu thiếu hoặc không ánh xạ được thì đưa vào đối soát, không tự tạo SKU hay ghi âm kho.
4. **BR-4** Nhận đơn bằng khóa duy nhất theo kết nối và mã đơn ngoài. Dùng inbox chống trùng, xử lý sự kiện đến sai thứ tự bằng phiên bản hoặc đọc lại trạng thái. Đẩy tồn qua outbox, thử lại có giới hạn. Mất kết nối ngừng đăng mới và chỉ trả lại hạn mức khi đã đối soát đơn đến chậm.
5. **BR-5** Màn hình Kênh bán hiển thị lần đồng bộ cuối, số SKU chưa khớp, lỗi và thao tác đối soát. Chưa mở rộng trả hàng, khuyến mãi chéo hoặc chia tiền tự động.

## Hợp đồng dự kiến

Dưới `/api/v1/stores/:storeId/channels` có tạo kết nối, xem mappings, kích hoạt, dừng và đối soát. Adapter đối tác chỉ gọi port nghiệp vụ đã kiểm tra ngữ cảnh. Bổ sung sau P0 các bảng `channel_connections`, `channel_listings`, `channel_allocations`, `channel_inbox`, `external_orders` với khóa shop và liên kết đến SKU, tồn, đơn. Phân biệt đơn online với mã nguồn kênh, không sử dụng `in_store` để chỉ sàn.

## Nghiệm thu trước khi mở thật

- **K1** Phát lại cùng đơn ba lần chỉ ghi một đơn và một lần giữ hàng. Hai kết nối khác nhau được phép dùng cùng mã đơn ngoài.
- **K2** Kho có 5, phân bổ 2 cho kênh ngoài, website chỉ bán tối đa 3. Đơn ngoài mua 1 thì 1 còn phân bổ, 1 giữ đơn và 3 còn cho web.
- **K3** Hủy kết nối trong lúc có đơn đến trễ không làm mất đơn hoặc nhả hàng hai lần. Tất cả thao tác trên shop A không thay đổi B.

Chốt đối tác, quyền sở hữu dữ liệu giá/tồn, luồng thanh toán và chính sách hủy trước khi thiết kế migration P1.
