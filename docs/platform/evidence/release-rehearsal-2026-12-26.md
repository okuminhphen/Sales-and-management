# Biên bản diễn tập phát hành, 2026-12-26

Máy phát triển, PostgreSQL 17. Dữ liệu do bộ test tích hợp của từng bản tạo ra, không phải dữ liệu thật. Lệnh: [`db:rehearse`](../../operations/runbook.md#diễn-tập-trước-khi-phát-hành).

## Từ revision 4, khi chưa có nhiều shop, tới revision 17

Nguồn là code ở commit `03c6179`: 7 migration, 94 đơn, 15 khoản thu, 82 dòng tồn, 146 tài khoản.

| Bước | Kết quả | Thời gian |
| --- | --- | --- |
| Sao lưu | 275 KB | 0,3 giây |
| Phục hồi | Khớp mọi cột của mọi bảng | 0,9 giây |
| Nâng cấp | 13 migration, từ 0008 tới 0020 | 1,3 giây |
| Đối soát | 113 số tổng giữ nguyên: đơn, dòng hàng, tiền, tồn từng chi nhánh, lượt giữ hàng, voucher, quyền, sự kiện chờ gửi | |
| Kiểm tra khởi động | API chấp nhận | |

Những gì migration đã đổi, đều có chủ đích:

- `stores` thêm `happyshop`. Mọi dữ liệu cũ thuộc shop này.
- `sizes`, `product_variants.size_id` và `order_items.size_name_snapshot` đã bỏ, vì chuyển sang tùy chọn sản phẩm.
- `industry_profiles.manifest` có thêm danh mục mẫu.

Trường hợp cần người quyết định: `happyshop` chưa có chủ, xử lý bằng `db:claim-store`. Sáu lượt giữ quá hạn, worker hết hạn sẽ nhả.
Một voucher còn giữ ở đơn đã hủy, do fixture của test.

## Quay lại từ revision 17 về 16

| Bản build | Database | Kết quả |
| --- | --- | --- |
| 17 | Đã nâng cấp | Chạy, `/health/live` 200 |
| 16 | Đã nâng cấp | Từ chối khởi động |
| 16 | Phục hồi từ bản sao lưu | Chạy, `/health/live` 200 |
| 17 | Chưa nâng cấp | Từ chối khởi động |

## Còn mở

- Phải chạy lại với bản sao dữ liệu thật khi có. Thời gian trên chỉ đúng với dữ liệu nhỏ.
- Callback VNPay đến trong lúc dừng máy chưa thử với cổng thật. VNPay gửi lại IPN khi không nhận được trả lời, và worker đối soát tự hỏi lại.
