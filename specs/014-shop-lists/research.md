# Research: Danh sách đơn và sản phẩm mở nhanh ở shop lớn

## Cách đo

PostgreSQL 17 trên máy phát triển, 2.000 shop, 500.000 đơn, 99.960 sản phẩm. Shop lớn có 300.000 đơn trong hai năm, 20.000 sản phẩm, một chi nhánh chính,
một chi nhánh nhỏ 10.000 đơn và một chi nhánh đã đóng với 3.000 đơn cũ nhất. Câu đọc giống hệt điều kiện và thứ tự của API, 20 dòng mỗi trang, lấy trung vị 5 lần sau
khi làm nóng. Câu ghi lấy trung vị 4 vòng chạy xen kẽ. Server đo tắt `fsync`, nên thời gian ghi chỉ dùng để so các phương án. Lượng nhật ký (WAL) đếm bằng byte
nên không phụ thuộc máy.

Ba phương án:

- **A**: index của revision 7.
- **B**: giữ A, thêm hai index cho danh sách của cả shop.
- **C**: bốn index mới thay bốn index cũ.

| Thời gian đọc (ms) | A | B | C |
| --- | ---: | ---: | ---: |
| Đơn của shop lớn, trang 1 | 104,9 | 0,12 | 0,12 |
| Đơn của shop lớn, trang 100 | 105,7 | 0,93 | 0,53 |
| Đơn của shop nhỏ | 0,16 | 0,15 | 0,09 |
| Đơn của chi nhánh chính | 123,4 | 0,16 | 0,09 |
| Đơn của chi nhánh nhỏ | 34,1 | 0,25 | 0,14 |
| Đơn của chi nhánh đã đóng | 3,2 | **56,6** | 0,10 |
| Đơn của khách mua 2.000 lần | 8,3 | 0,98 | 0,11 |
| Đơn của khách đã ngừng mua | 0,55 | 0,51 | 0,12 |
| Sản phẩm của shop lớn, trang 1 | 0,20 | 0,16 | 0,09 |
| Sản phẩm của một danh mục | 1,56 | 0,19 | 0,12 |
| Đếm đơn của shop lớn | 44 | 54 | 50 |

| Nhật ký ghi (MB) và thời gian (ms) | A | B | C |
| --- | ---: | ---: | ---: |
| Thêm 20.000 đơn | 18,10 · 1.091 | 19,93 · 1.171 | 19,04 · 1.076 |
| Xác nhận 20.000 đơn | 20,53 · 1.235 | 22,09 · 1.264 | 19,93 · 1.126 |
| Thêm 10.000 sản phẩm | 5,12 · 310 | 7,73 · 397 | 5,23 · 307 |

Chênh lệch dưới 0,1 ms khi đọc và dưới 10% thời gian khi ghi là dao động giữa các lần đo.

## R1. Thay bốn index thay vì thêm hai

- **Decision**: Phương án C.
- **Rationale**: Ở phương án B, PostgreSQL chọn đi dọc danh sách đơn mới nhất của cả shop rồi bỏ các đơn của chi nhánh khác. Chi nhánh đã đóng nằm ở cuối danh
  sách nên chậm từ 3 ms lên 57 ms. Index cũ không cứu được, vì nó xếp theo `created_at` còn danh sách sắp theo `placed_at`. C bỏ hẳn trường hợp này.
- **Rationale**: B ghi nhiều hơn A 10% cho mỗi đơn và 51% cho mỗi sản phẩm. C chỉ hơn 5% và 2%, còn xác nhận đơn thì ghi ít hơn A.
- **Alternatives considered**: B, như trên. Đổi thứ tự hiển thị sang `created_at`: làm thay đổi danh sách mà khách và chủ shop thấy.

## R2. Bốn index cũ không còn ai dùng

- **Decision**: Bỏ `idx_orders_status_created`, `idx_orders_branch_status_created`, `idx_orders_customer_created` và `idx_products_status_created`.
- **Rationale**: Đã đọc mọi câu truy vấn hai bảng này trong `apps/api` và `apps/ai-service`. API chỉ có ba danh sách đơn: cả shop, một chi nhánh, một khách. Các câu
  còn lại tìm theo `id` hoặc `checkout_key`. Không câu nào lọc đơn theo trạng thái hoặc lấy sản phẩm trên mọi shop theo ngày tạo.
- **Phải sửa kèm**: Gợi ý sản phẩm của AI service tìm đơn của khách theo `customer_id` mà không nêu shop, nên đang dựa vào index cũ. Giữ nguyên câu này thì PostgreSQL quét
  cả bảng đơn: 128 ms với 500.000 đơn. Nối thêm `store_id` thì còn 0,4 ms, kết quả không đổi vì khóa ngoại đã buộc đơn và khách cùng shop.
- **Rationale**: Khóa ngoại tới chi nhánh và khách vẫn có index mở đầu bằng đúng hai cột của khóa.
- Khi có bộ lọc đơn theo trạng thái thì đo lại rồi thêm index cho nó.

## R3. Không cần `DESC`, và luôn mở đầu bằng `store_id`

- **Decision**: Cột tăng dần, `store_id` đứng đầu.
- **Rationale**: PostgreSQL đọc ngược một index với tốc độ như đọc xuôi. Kế hoạch thật là `Index Scan Backward`. Mở đầu bằng `store_id` khớp điều kiện của mọi câu và
  khớp [thiết kế đích](../../docs/platform/target-schema.dbml).

## R4. Test đọc kế hoạch của chính câu truy vấn thật

- **Decision**: Test gọi repository thật, lấy câu SQL đã gửi rồi `EXPLAIN` khi tắt quét bảng và sắp xếp. Còn bước `Sort` nghĩa là không index nào có đúng thứ tự.
- **Rationale**: Đổi điều kiện hoặc thứ tự của danh sách mà quên index thì test đỏ. Không phụ thuộc lượng dữ liệu hay tốc độ máy.
- **Decision**: Thêm test so mọi index có tên trong DBML với database, theo đúng thứ tự cột.

## R5. Chưa xử lý phần đếm

- **Giới hạn**: Mỗi lần mở danh sách, API còn đếm tổng số đơn. Shop 300.000 đơn mất khoảng 50 ms cho phần này, trước và sau như nhau. Muốn nhanh hơn phải đổi cách
  phân trang, ví dụ chỉ có nút xem tiếp. Shop vài nghìn đơn không cảm nhận được.
