# Research: Mỗi bản ghi của shop được nhận diện cùng với shop

## Cách đo

PostgreSQL 17 trên máy phát triển, 2.000 shop, 500.000 đơn, 99.960 sản phẩm. Hai bản sao của cùng một database, một bản dùng khóa của revision 8, một bản dùng khóa của
revision 9. Đọc lấy trung vị 7 lần sau khi làm nóng, ghi lấy trung vị 5 lần. Server đo tắt `fsync`, nên thời gian chỉ dùng để so hai bản. Lượng nhật ký (WAL)
đếm bằng byte nên không phụ thuộc máy.

| | Khóa cũ | Khóa mới |
| --- | ---: | ---: |
| Thêm 20.000 đơn | 21,75 MB · 1.389 ms | 21,75 MB · 1.157 ms |
| Xác nhận 20.000 đơn | 19,92 MB · 1.048 ms | 19,92 MB · 866 ms |
| Thêm 10.000 sản phẩm | 5,31 MB · 298 ms | 5,31 MB · 243 ms |
| Tìm một đơn bằng `id` | 0,012 ms | 0,020 ms |
| Tìm một đơn bằng shop và `id` | 0,012 ms | 0,022 ms |
| 20 đơn mới nhất kèm khách | 0,053 ms | 0,077 ms |

Lượng ghi bằng nhau vì hai bản có cùng các index, chỉ khác index nào mang tên khóa chính. Chênh lệch thời gian là dao động giữa các lần đo.

Nâng cấp database revision 8 có 500.000 đơn mất 6,3 giây. Nội dung bảng đơn và sản phẩm giống hệt trước, so bằng mã băm. Định nghĩa của 161 khóa ngoại giống hệt trước.

## R1. Hai khóa đổi chỗ, không thêm index

- **Decision**: Khóa chính là `(store_id, id)`, còn `id` thành unique.
- **Rationale**: Unique `(store_id, id)` đã có sẵn cho khóa ngoại từ revision 5. Đổi chỗ hai khóa thì không lệnh ghi nào nặng thêm.
- **Alternatives considered**: Thêm khóa mới cạnh hai khóa cũ: mỗi bảng thừa một index.

## R2. Giữ unique của `id` tới T12b

- **Decision**: Giữ `uq_<bảng>_id` ở 42 bảng.
- **Rationale**: Khoảng 244 câu SQL tìm bản ghi chỉ bằng `id`. Thử bỏ khóa này ở bảng đơn thì PostgreSQL đọc cả index của khóa chính: 22 ms với 500.000 đơn, và tăng theo số đơn.
- T12b thêm shop vào các câu đó. Sau T12b đo lại rồi bỏ khóa này nếu không câu nào còn cần.

## R3. Dựng lại khóa ngoại trong cùng giao dịch

- **Decision**: Migration đọc định nghĩa khóa ngoại từ PostgreSQL, bỏ ra, đổi khóa, rồi dựng lại đúng định nghĩa đó.
- **Rationale**: Khóa ngoại gắn với unique mà nó trỏ tới nên unique không đổi được khi khóa ngoại còn đó. Đọc định nghĩa từ database thì không chép sót quy tắc xóa.
  PostgreSQL kiểm lại toàn bộ dữ liệu khi dựng khóa ngoại.

## R4. Hai bảng nối

- **Decision**: Thêm shop vào đầu khóa và bỏ index `(store_id)`.
- **Rationale**: Khóa mới mở đầu bằng shop nên thay được index đó. Khớp [thiết kế đích](../../docs/platform/target-schema.dbml).
- **Phải sửa kèm**: Lúc nhận voucher, API tìm chi nhánh được áp dụng mà không nêu shop. Câu này nay nêu shop để dùng được khóa mới. Không còn câu nào khác đọc hai bảng.

## R5. Thứ tự cột trong model

- **Decision**: Model khai báo `id` trước, `storeId` sau. Database thì ngược lại.
- **Rationale**: Sequelize nối bảng bằng cột khóa đầu tiên của model. Để `storeId` đứng đầu thì mọi phép nối sai. Test giữ quy tắc này cho từng model.

## R6. Điều chưa đạt

- **Giới hạn**: Chưa chia được bảng hoặc dùng Citus ngay sau bước này. Còn phải bỏ các unique không có `store_id`, và mọi câu truy vấn phải nêu shop.
- Bảng `assistant_runs` có sẵn một index thừa từ trước, `idx_assistant_runs_conversation`, đã nằm trong `uq_assistant_runs_trigger`. Không thuộc phạm vi này nên chưa bỏ.
