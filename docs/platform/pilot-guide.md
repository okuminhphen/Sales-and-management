# Ngồi thử cùng chủ shop · T37

## Trước buổi thử

Trợ lý **mặc định tắt**. Trên [máy Windows đã chuẩn bị](../process/local-development.md), đặt `STORE_ASSISTANT_ENABLED`, `V2_STORE_STUDIO_ENABLED`, `VITE_STORE_STUDIO_ENABLED` và `VITE_STORE_ASSISTANT_ENABLED` thành `true` trong `.env` ở gốc dự án. Điền `AI_INTERNAL_TOKEN` và `GEMINI_API_KEY`, rồi chạy `.\start-local.cmd` tại đó. Đợi báo sẵn sàng.

Mở `/studio` bằng tài khoản thử khác, chọn **Gợi ý từ mô tả** rồi **Tạo bản nháp và xem 3 phương án**. Nếu chỉ thấy mẫu có sẵn, nhờ kiểm tra trước khi đo. Chuẩn bị hai cửa sổ riêng cho chủ shop đã xác minh và khách thử. Dùng dữ liệu giả, không chuyển tiền.

## Trong buổi thử

Xin phép ghi thời gian và chỗ vướng. Chỉ đọc từng việc ở cột đầu, không chỉ nút hoặc gợi ý câu chữ. Cho người thử tự quyết định khi nào ưng ý. Khi họ cần giúp, ghi thời điểm, nội dung giúp và cho thử tiếp. Ghi cả lúc bỏ dở.

Mã buổi ___ · Giải pháp ___ · Cách dựng ___ · Dùng gợi ý chính ___ · Số lượt sửa bằng lời ___

| Việc nhờ làm | Bắt đầu | Xong hoặc dừng | Vướng ở đâu, có giúp gì |
| --- | --- | --- | --- |
| Mở một shop thử cho mặt hàng anh/chị bán | | | |
| Dùng trợ lý dựng trang, xem và giữ bản mình ưng | | | |
| Tự thêm ảnh mở đầu, dùng lại ở phần giới thiệu, mô tả và lưu | | | |
| Thêm một món để khách có thể tới lấy | | | |
| Đăng trang cho khách xem | | | |
| Làm khách đặt thử một đơn | | | |
| Trở lại làm chủ, xử lý đến khi giao xong | | | |

Ghi riêng lúc chọn cách tạo, nhận ba bản, ưng bản xem thử, dùng làm nháp, mở bán và hoàn tất đơn. Tính thời gian tới bản ưng ý từ lúc chọn cách tạo, chưa tính nhập hàng. Ghi nháp được giữ trong hai lượt sửa hay không, kể cả phiên bỏ dở. Tách AI, mẫu và thủ công. Không ghi tên, liên hệ, đường dẫn shop, hội thoại hoặc ảnh màn hình.

## Đối chiếu sau khi đã ghi chỗ vướng

- Bản gợi ý được chọn sẵn. **Dùng phương án này làm bản nháp** rồi chỉnh trong **Chỉnh trang** và **Lưu bản nháp**. Hàng minh họa không mua được.
- Thử tải ảnh rồi đưa khối lên trên. Kiểm tra ảnh đi theo đúng khối. **Bỏ ảnh** ở mọi khối trước khi lưu, bấm **Xóa**, thử **Giữ ảnh** rồi **Xác nhận xóa**. Kiểm tra tiêu điểm quay về **Tải ảnh lên**. Với ảnh đã lưu, kiểm tra lời giải thích vì sao cần giữ ảnh. Nếu đủ 100 ảnh, xóa ảnh chưa dùng rồi thử tải lại.
- Ở **Chỉnh trang**, mở **Phần mở đầu → Có ảnh → Tải ảnh lên**. Thử chọn lại ảnh ở **Giới thiệu**, viết mô tả khác, bỏ ảnh ở một khối rồi kiểm tra khối kia. Dùng ảnh mẫu không có thông tin cá nhân. Sau khi lưu, thử đổi tiêu đề bằng lời, xem trước trên điện thoại và khôi phục bản cũ.
- Trong **Quản lý bán hàng**, tạo chi nhánh có **Khách nhận hàng tại đây**. Tạo danh mục nếu thiếu. **Thêm sản phẩm**, chọn danh mục, loại hàng, điền thuộc tính, giá, mã SKU và **Đăng bán**. Vào **Sửa tồn**, nhập thêm ở đúng chi nhánh, **Ghi nhận**.
- Về **Soạn trang**, tải lại, kiểm danh sách việc cần làm, **Mở bán** và xác nhận. Mở `/s/<địa-chỉ-ngắn>` ở cửa sổ khách, đăng nhập, chọn hàng, vào giỏ, chọn điểm nhận và **Tiền mặt khi nhận hàng**. Trong đơn của shop, xác nhận đơn, báo hàng đã sẵn sàng, giả lập nhận đủ tiền và giao hàng.

## Phỏng vấn sau thử

Với hai chủ shop đọc lại [PRD](prd.md), mời họ đọc mục 1–3 và 5 trước câu 6. Tách lần đọc này khỏi số đo của 20 người mới, 5 người mỗi giải pháp.

1. Khi bắt đầu, anh/chị muốn trang này giúp khách làm gì?
2. Anh/chị phân biệt ba bản bằng cách nào?
3. Điều gì khiến anh/chị giữ một bản hoặc bỏ cả ba?
4. Khi sửa trang, điều gì diễn ra khác với dự tính?
5. Nếu làm lại một mình, anh/chị sẽ dừng ở đâu, vì sao?
6. Đọc lại hành trình trong PRD, anh/chị sẽ kể lại quy trình ở cửa hàng mình thế nào?
7. Những loại hàng, cách phân nhóm và lựa chọn nào cần cho khách của anh/chị?
8. Ai cần được xem hoặc sửa những gì giữa các shop và chi nhánh?
9. Cách nhận hàng, thu tiền, hủy hay hoàn đơn ở shop anh/chị diễn ra thế nào?
10. Trước khi dùng cho khách thật, anh/chị cần biết thêm gì về dữ liệu, chi phí hoặc giới hạn của trợ lý?
