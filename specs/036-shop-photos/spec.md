# 036 · Ảnh trang shop trong Studio

Chủ shop tải JPEG, PNG hoặc WebP tối đa 5 MiB, chọn lại, mô tả và bỏ ảnh ngay ở Mở đầu kiểu Có ảnh và Giới thiệu. Xem trước đổi ngay, dùng được bằng bàn phím ở 320 px. Khi lỗi vẫn giữ tiêu điểm và cho thử lại.

- Mỗi shop tối đa 100 ảnh. Bỏ ảnh chỉ gỡ khỏi khối. Xác nhận ngay trong trang trước khi xóa. Chặn xóa nếu bất kỳ khối đang sửa, bản đã lưu hay phương án còn áp dụng được nào dùng ảnh. Giữ ảnh của bản cũ để khôi phục được. Mô tả thuộc từng khối trong revision, cùng ảnh có thể dùng trong hai ngữ cảnh.
- Chỉ chủ có quyền sửa trang mới được liệt kê, tải và xóa ảnh. Lưu và mở bán kiểm mã ảnh như mã món cùng shop. Khách chỉ nhận ảnh được dùng trên trang đang mở. Mở đầu ưu tiên ảnh đã chọn, banner, rồi món mới. Ảnh hỏng nhường chỗ cho nội dung.
- Trợ lý chỉ thấy trang đã gỡ dữ liệu ảnh. Cờ `hasPhotos` cho biết shop đã có ảnh để bỏ qua câu “chưa có ảnh” trong mô tả cũ. Máy chủ giữ ảnh khi đổi chữ, chuyển khối và tạo phương án có mở đầu kiểu ảnh. Ghép các khối giới thiệu theo thứ tự trong từng phương án. Từ chối ảnh mô hình tự điền. Phần khóa giữ nguyên từng byte.
