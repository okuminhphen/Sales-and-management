# HappyShop · Landing page và Studio mô phỏng

Cập nhật 2026-12-18 · Bản tĩnh phục vụ review. [Phạm vi sản phẩm](../../docs/platform/README.md)

## Trải nghiệm trên máy

Mở [index.html](index.html) bằng trình duyệt. Để vào thẳng luồng tạo shop, mở [studio.html](studio.html). Không cần cài dependency, bật API hoặc cấu hình khóa AI. Có thể sao chép nguyên thư mục này sang máy khác. Hai trang sử dụng CSS và hình minh họa SVG cục bộ.

- Ở Studio, thử **Cửa hàng tổng hợp → Nhận gợi ý → Xem 3 phương án → Chọn giúp tôi**. Đổi màu, bố cục, tiêu đề, vị trí thông số bằng lệnh mẫu, rồi thử hoàn tác.
- Lưu nháp và xác nhận mở bán thử. Chọn sản phẩm, biến thể, thêm vào giỏ. Đóng giỏ để chọn tiếp. Thanh toán mô phỏng, bàn giao hoặc hủy rồi xem số tồn của shop. Các thao tác không gửi đơn, tiền hay yêu cầu ra ngoài.
- Dùng **Cửa hàng của tôi** để vào lại shop, tạo shop thứ hai hoặc sửa nháp. Chọn Minh Anh và Hoàng Nam ở đầu trang để kiểm tra trải nghiệm hai người dùng.

## Phạm vi

`index.html` là trang giới thiệu. `studio.html`, `studio.css`, `studio.js` và `catalog.js` chỉ dành cho bản thử. Hai trang dùng chung `base.css` và `illustrations.js`. Các CTA dẫn đến bản thử. AI nhận diện từ khóa và dùng bố cục định sẵn. Kết quả không do mô hình sinh. Không có tài khoản, phân quyền máy chủ hay thanh toán thật. Thay đổi chỉ được giữ trong localStorage của trình duyệt khi cho phép. Không nhập dữ liệu cá nhân, mật khẩu hoặc thông tin thẻ. Không coi thao tác đổi chủ mẫu là biện pháp bảo mật.

## Phát triển, phát hành và thử sự cố

Có thể phục vụ từ root repository bằng lệnh bên dưới rồi truy cập [localhost](http://127.0.0.1:4174/). Chỉ phục vụ thư mục tĩnh.

```powershell
py -3.12 -m http.server 4174 --bind 127.0.0.1 --directory apps/landing
```

1. Triển khai riêng thư mục này lên static hosting/CDN và origin độc lập với máy chủ bán hàng. Chỉ đóng gói các tệp HTML, CSS và JS trong thư mục. Không gửi source ứng dụng, thư mục gốc, biến môi trường hoặc bí mật. Phát hành theo phiên bản và giữ gói tốt gần nhất để quay lui.
2. Dùng tên miền giới thiệu và host ứng dụng khác nhau, không dùng reverse proxy của ứng dụng làm đường vào bắt buộc cho landing. Để cookie đăng nhập chỉ có hiệu lực trên host ứng dụng. Landing không đọc token hoặc tải cấu hình từ dịch vụ kinh doanh.
3. Khi nối sản phẩm thật, giữ bản trải nghiệm cục bộ riêng, thêm liên kết cố định sang Studio thật và thông báo trạng thái tại landing. Tránh gọi API đồng bộ để quyết định render. Khi ứng dụng lỗi, người dùng vẫn xem được nội dung và thử giao diện, đồng thời biết việc đăng ký và các thao tác thật tạm gián đoạn.
4. Nghiệm thu với một bản sao chỉ chứa thư mục này. Trong môi trường thử chặn các host Web, API, AI, loại cache rồi nạp lại landing và Studio mô phỏng. Kiểm cả bốn ngành, liên kết, asset và giao diện mobile. Tách cảnh báo khả dụng của landing khỏi API. Cần kiểm cả lỗi DNS/CDN dùng chung khi chọn hạ tầng.

Các bước triển khai là đề xuất. Chưa xuất bản website, cấu hình domain, thay đổi CI hoặc tắt dịch vụ đang chạy.

## Kiểm tra demo

Sau khi cài workspace của repo, chạy `node --test scripts/landing/demo.test.cjs` từ root. Bài kiểm tra dùng jsdom có sẵn để thử bốn giải pháp, đơn hỗn hợp, tách dữ liệu hiển thị giữa hai chủ mẫu, chọn thủ công và liên kết landing. Có thể mở HTML bằng trình duyệt mà không cần cài công cụ kiểm thử.
