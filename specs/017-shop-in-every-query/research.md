# Research: Mỗi câu truy vấn nêu shop của dữ liệu

## Cách đo

PostgreSQL 17 trên máy phát triển, revision 11, 2.000 shop, 500.000 đơn, 99.960 sản phẩm, 199.920 SKU, 200.000 sự kiện. Đọc lấy trung vị 9 lần sau khi làm nóng, ghi lấy trung vị 5 lần.
Server đo tắt `fsync`, nên thời gian chỉ dùng để so sánh. Số trang đọc và lượng nhật ký (WAL) không phụ thuộc máy.

| Đọc | Quên shop | Nêu shop |
| --- | ---: | ---: |
| Một đơn theo số | 73 ms · 10.639 trang | 0,012 ms · 4 trang |
| SKU của một sản phẩm | 12 ms · 2.766 trang | 0,009 ms · 4 trang |
| Lựa chọn của một SKU | 11 ms · 1.666 trang | 0,012 ms · 4 trang |
| Tồn của một SKU | 0,007 ms · 4 trang | 0,008 ms · 4 trang |

Hai dòng SKU và lựa chọn đã chậm từ trước, vì index của chúng mở đầu bằng `store_id` từ khi tạo. Dòng đơn hàng chỉ chậm khi bỏ `uq_orders_id`.

| Ghi | Có `uq_<bảng>_id` | Không có |
| --- | ---: | ---: |
| Thêm 20.000 đơn | 18,57 MB | 16,32 MB |
| Thêm 10.000 sản phẩm | 5,56 MB | 4,75 MB |

Lượng ghi giảm 12% và 15%. Thời gian ghi dao động nhiều hơn mức chênh lệch nên không kết luận được. 42 index này chiếm khoảng 29 MB trong database đo.

| Worker nhận một sự kiện, 66.667 sự kiện chưa có nơi nhận | Thời gian |
| --- | ---: |
| Revision 10 | 48 ms |
| Bỏ `uq_outbox_events_id`, giữ index cũ | 24 ms |
| Revision 11, index `(event_type, id)` của sự kiện đang chờ | 0,17 ms |

Nâng cấp database trên từ revision 10 mất 4,3 giây, gồm cả thời gian khởi động lệnh. Số đơn, số sản phẩm và tổng các số đơn giữ nguyên.

## R1. Kiểm câu SQL lúc test chạy, không đọc mã nguồn

- **Decision**: Một setup của Vitest bọc hàm gửi câu lệnh của Sequelize trong mọi test tích hợp. Câu do `apps/api/src` gửi mà có bảng thuộc shop chưa nêu shop thì test đỏ.
- **Rationale**: Nhiều câu ghép từ nhiều mảnh, nên đọc mã nguồn không thấy câu hoàn chỉnh. Lúc chạy thì thấy đúng câu gửi tới database, kể cả câu do model sinh ra.
- **Alternatives considered**: Quét mã nguồn: báo nhầm 9 câu ghép điều kiện. Row-Level Security: chặn được cả trong production, nhưng mỗi giao dịch phải đặt shop trước, worker cần role riêng. Có thể thêm sau, không thay cho index đúng.
- **Giới hạn**: Câu không có test nào chạm tới thì không bị kiểm. Đợt này đã quét thêm mã nguồn một lần, 9 câu còn lại đều ghép điều kiện shop lúc chạy.

## R2. Thế nào là đã nêu shop

- **Decision**: Mỗi bảng phải có `store_id` so với một giá trị, hoặc với `store_id` của bảng đã nêu shop trong cùng câu. Câu con và từng nửa của `UNION` được xét riêng.
- **Rationale**: Khóa ngoại ghép bảo đảm dòng con cùng shop, nhưng PostgreSQL không dùng điều đó để chọn index. Phải viết ra thì index mới được dùng.
- Trước đây [quy tắc](../001-store-scope-orders/research.md) chỉ đòi câu đầu tiên lọc shop. Quy tắc mới thay cho quy tắc đó.

## R3. Câu cố ý đọc mọi shop

- **Decision**: Mở đầu câu bằng `/* every shop: <lý do> */`. Hiện có sáu câu: nhận sự kiện, nhận việc dọn ảnh, kiểm ảnh còn dùng, tìm chỗ giữ hết hạn, và hai câu tìm khoản thanh toán theo mã đã ký.
- **Rationale**: Lý do nằm ngay ở câu lệnh và hiện cả trong nhật ký của database. Thiếu lý do thì test vẫn đỏ.
- Kiểm ảnh còn dùng phải đọc mọi shop. Xóa ảnh không hoàn lại được, nên chỉ xóa khi không ai còn hiện.

## R4. Bỏ unique của `id`

- **Decision**: Bỏ `uq_<bảng>_id` ở 42 bảng.
- **Rationale**: Không khóa ngoại nào trỏ tới và không câu nào còn dùng. Số vẫn do một bộ đếm chung cấp.
- **Đánh đổi**: Database không còn tự chặn việc chèn tay một số trùng ở shop khác. Ứng dụng không tự đặt số.

## R5. Index của hàng đợi sự kiện

- **Decision**: `(event_type, id)` cho sự kiện có `published_at` trống, thay cho `(published_at, locked_at, id)`.
- **Rationale**: Sự kiện đơn hàng chưa có nơi nhận nên nằm lại mãi. Index cũ khiến worker đọc hết chúng ở mỗi lần nhận việc, và số này tăng theo số đơn.

## R6. Kiểm lại bộ kiểm tra

Bỏ thử shop ở 12 câu thuộc 12 file, mỗi lần một câu: cả 12 lần test đỏ và nêu đúng file, bảng.
