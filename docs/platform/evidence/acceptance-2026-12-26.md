# Biên bản nghiệm thu A–G, 2026-12-26

Máy phát triển Windows, PostgreSQL 17, dữ liệu thử. Bài thử nằm ở [kế hoạch](../plan.md#3-nghiệm-thu-xuyên-suốt).

| Bài | Kết quả | Bằng chứng |
| --- | --- | --- |
| A · Hai shop trùng tên | Đạt | [Đơn hàng](../../../apps/api/tests/integration/storeScopeOrders.test.ts), [địa chỉ web](../../../apps/api/tests/integration/storeScopeWeb.test.ts), [hàng và ảnh](../../../apps/api/tests/integration/storeScopeCatalog.test.ts), [kho](../../../apps/api/tests/integration/storeScopeInventory.test.ts), [tiền](../../../apps/api/tests/integration/storeScopePayments.test.ts), [socket](../../../apps/api/tests/integration/storeScopeRealtime.test.ts), [worker](../../../apps/api/tests/integration/storeScopeEvents.test.ts), [AI](../../../apps/ai-service/tests/test_store_scope.py) |
| B · Trợ lý tiếng Việt | **Một phần** | [Ca lỗi](../../../apps/api/tests/integration/storeAssistant.test.ts) đạt: đầu ra sai, bịa giá, quá hạn, mất quyền. Cập nhật 27/12, [Gemini thật](assistant-briefs-2026-12-27.md) đạt 20/40 theo điểm gốc, 21/40 khi chấm lại. Sau sửa đạt 58/60 bài chính và 6/8 bài giữ kín. Bản cuối đạt 20/20 bài chính và 8/8 bài hồi quy, còn 7/8 khi bắt buộc có khối điểm nhận ở H5. Sau khi sửa, H5 đạt 2/2. Không ghi nhận vi phạm chắc chắn hay lỗi mềm ở bản cuối. Chưa có chủ shop đánh giá |
| C · Vòng đời nháp | Đạt | [Trợ lý và sửa tay ở hai tab](../../../apps/api/tests/integration/storeAssistant.test.ts), [xuất bản, gỡ, khôi phục](../../../apps/api/tests/integration/storefrontPublish.test.ts) |
| D · Một đơn trọn vẹn | Đạt | [Từ đặt hàng tới báo cáo](../../../apps/api/tests/integration/acceptance.test.ts), [hoàn tiền và đối soát](../../../apps/api/tests/integration/refunds.test.ts). VNPay là cổng giả ký đúng cách |
| E · Chuyển giao | Đạt với dữ liệu thử | [Biên bản diễn tập](release-rehearsal-2026-12-26.md) |
| F · Landing | Đạt | Mục dưới, [test](../../../scripts/landing/demo.test.cjs) |
| G · Shop tổng hợp | Đạt | [Đơn có hai loại hàng](../../../apps/api/tests/integration/acceptance.test.ts), [sản phẩm và bộ lọc](../../../apps/api/tests/integration/storeProducts.test.ts) |

[Ma trận tính năng](../specs/online-retail.md) được kiểm bằng cùng bộ test, cộng [giỏ và voucher](../../../apps/api/tests/integration/quoteCheckout.test.ts), [đánh giá, yêu thích, thông báo](../../../apps/api/tests/integration/storeScopeEngagement.test.ts) và [nhân viên](../../../apps/api/tests/integration/staffGrants.test.ts).

## Tắt từng phần

| Đã tắt | Kết quả |
| --- | --- |
| Dịch vụ AI | Chat trả 502 ngay. Trang shop, danh sách hàng, báo giá và đặt đơn vẫn chạy |
| Một shop, bằng lệnh tạm ngưng | Khách không xem hàng và không đặt được ở shop đó. Chủ shop vẫn xem được đơn. Shop khác bán bình thường. Khôi phục có hiệu lực ngay |
| Web, API, AI và PostgreSQL | Trang giới thiệu và bản thử mở đủ ở khổ điện thoại, từ một bản sao chỉ có thư mục landing. Chỉ tải tệp của chính nó |
| Database, khi chạy `ops:check` | Mã kết thúc 2 |

## Thử tải

Dữ liệu: 201 shop, 20.200 sản phẩm, 200.000 đơn. Một shop giữ một phần tư số đơn và nhận một phần tư lượt vào. 30 người thao tác liên tục, không nghỉ, trong 40 giây.
API, PostgreSQL và máy phát tải chung một máy.

| Trang | p95 trước khi sửa | p95 sau khi sửa |
| --- | --- | --- |
| Đơn cần xử lý | 3.928 ms | 289 ms |
| Mọi đơn | 3.030 ms | 213 ms |
| Tìm đơn | 1.991 ms | 295 ms |
| Đặt đơn | 1.185 ms | 207 ms |
| Báo giá | 860 ms | 125 ms |
| Báo cáo một tháng | 624 ms | 89 ms |
| Sản phẩm | 565 ms | 58 ms |
| Danh sách sản phẩm | 554 ms | 60 ms |
| Trang shop | 422 ms | 39 ms |
| **Yêu cầu mỗi giây** | **80** | **369** |

Nguyên nhân chậm: để đếm việc của một shop, PostgreSQL đọc khoản thu và đơn đã hủy của mọi shop. Câu truy vấn đó giờ chỉ đọc theo từng đơn của shop,
và migration 0021 thêm chỉ mục cho đơn đã hủy. [Test](../../../apps/api/tests/integration/storeListIndexes.test.ts) giữ kế hoạch truy vấn này.

Không có lỗi 5xx. Một số lần đặt đơn bị từ chối vì mỗi khách chỉ được có ba đơn chờ, đúng thiết kế.
Diễn tập sao lưu, phục hồi và đối soát với bộ dữ liệu này hết khoảng 20 giây.

## Còn mở

- T37 còn [thử với chủ shop](../pilot-guide.md).
- VNPay với tài khoản merchant thật, gồm cả hoàn tiền: trước khi shop đầu tiên nhận tiền thật.
- Số đo trên máy chủ thật. Tìm đơn ở shop có hơn 50.000 đơn đã sát mức 300 ms, khi lớn hơn nữa cần chỉ mục tìm kiếm.
- Bộ test bỏ qua khi thiếu dịch vụ: RabbitMQ, Gemini. Chạy tay trước khi phát hành.
