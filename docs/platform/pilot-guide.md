# Ngồi thử cùng chủ shop · T37

## Trước buổi thử

Trợ lý **mặc định tắt**. Trên [máy Windows đã chuẩn bị](../process/local-development.md), đặt `STORE_ASSISTANT_ENABLED`, `V2_STORE_STUDIO_ENABLED`, `VITE_STORE_STUDIO_ENABLED` và `VITE_STORE_ASSISTANT_ENABLED` thành `true` trong `.env` ở gốc dự án. Điền `AI_INTERNAL_TOKEN` và `GEMINI_API_KEY`, rồi chạy `.\start-local.cmd` tại đó. Đợi báo sẵn sàng.

Mở `/studio` bằng tài khoản thử khác, chọn **Gợi ý từ mô tả** rồi **Tạo bản nháp và xem 3 phương án**. Nếu chỉ thấy mẫu có sẵn, nhờ kiểm tra trước khi đo. Chuẩn bị hai cửa sổ riêng cho chủ shop đã xác minh và khách thử. Dùng dữ liệu giả, không chuyển tiền.

## Ghi nhận nhóm thử R07

Đọc PRD riêng với hai chủ shop theo câu hỏi ở cuối trang. Ghi lại cách họ hiểu các bước và điều cần sửa, tách khỏi nhóm 20 người mới. Sao chép [bảng quan sát 20 buổi](pilot-observations.csv) ra ngoài Git. Mỗi ngành có 5 mã. Không ghi tên, số điện thoại, lời nhắc, liên kết ảnh hay token. Để trống khi chưa đo, chỉ ghi 0 khi đã xác nhận.

- Ghi cách dựng `AI` hoặc `thu_cong`. Đếm giây từ lúc chọn cách tạo đến khi người thử ưng bản xem trước, trước nhập hàng. Ghi cả thời gian đến lúc dừng nếu bỏ dở và đánh dấu chưa có bản ưng ý.
- Ghi có/không bằng 1/0. Đếm người có bản ưng ý và không cần giúp trong cả 20 người, mục tiêu ít nhất 16. Báo trung vị thời gian hoàn thành, mục tiêu ≤ 300 giây, kèm số người đã xong và bỏ dở. Tách theo ngành và cách dựng.
- Với AI, ghi số phiên đã nhận phương án và số phiên giữ bản trong tối đa hai lượt sửa ngay sau buổi. Chia tổng số phiên giữ bản cho tổng phiên có phương án, mục tiêu ≥ 60%. Tách theo việc dùng nút chọn hộ. Đừng lấy trung bình các tỷ lệ từng người.
- Sau 24 giờ chỉ tính shop hợp lệ đã đủ thời gian quan sát. Tử số là shop mở bán có SKU thật trong 24 giờ, mục tiêu ≥ 50%. Loại shop thử nội bộ. Nếu mẫu số bằng 0, ghi chưa đo được. Theo dõi đơn hoàn tất riêng sau 14 ngày từ khi mở bán.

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

## Đọc số sau buổi thử

**Ngay sau mỗi buổi**, mở cửa sổ lệnh ở thư mục gốc dự án trên máy đã cấu hình kết nối dữ liệu. Chạy dòng đầu để xem bảng, dòng sau để cất kết quả. Thay ngày, địa chỉ ngắn của shop nội bộ và tên tệp cho từng buổi. Dùng tên mới để giữ lại lần trước.

```powershell
npm run pilot:report
npm run --silent pilot:report -- --from 2026-12-21 --to 2026-12-25 --exclude thu-noi-bo,shop-mau --json > buoi-01.json
```

- Hai ngày là **ngày tạo shop**, tính từ đầu ngày đầu đến hết ngày cuối theo giờ Việt Nam. Bỏ cả hai để xem mọi ngày. Bỏ `--exclude` và danh sách phía sau nếu không có shop nội bộ. Shop cũ luôn được loại. Dùng `--silent` để npm không in lại dòng lệnh và danh sách loại vào tệp. Muốn xem bảng cùng nhóm, bỏ `--json > buoi-01.json`.
- Chạy lại với cùng ngày và danh sách loại sau 24 giờ từ khi tạo shop và sau 14 ngày từ khi mở bán. Báo cáo theo dõi đến lúc chạy. Phiên trợ lý, lượt và phương án bị xóa sau **7 ngày**. Giữ bản đã lưu sau mỗi buổi để đối chiếu. Không cộng các lần chụp có cùng shop.
- Đọc cột tổng và từng giải pháp. Ví dụ, **3/5 (60%)** nghĩa là 3 trong 5 phiên đã nhận phương án có bản được dùng trong tối đa hai lượt sửa. Tính cả phiên bỏ dở và xóa nháp. Mỗi lần gửi yêu cầu sửa trước khi dùng đều tính một lượt, kể cả khi lỗi hoặc phải hỏi lại.
- Ba dòng “Đã dùng” tính theo **phương án ban đầu**, kể cả sau hơn hai lượt sửa. Nếu chủ shop sửa bản gợi ý rồi dùng thì vẫn tính là “đúng gợi ý”. Nếu không có bản nào khớp bản lưu, có nhiều bản khớp hoặc không tìm được bản ban đầu thì ghi “chưa xác định”. Vẫn ghi tay việc bấm chọn hộ.
- **Giữ nháp đầu** đo gần đúng từ tạo shop đến lần đầu lưu tay hoặc dùng phương án. Hệ thống không biết lúc chọn cách tạo, lúc thấy ưng hay có ai giúp. Dùng giờ ghi trên phiếu để đối chiếu mục tiêu 5 phút và 16/20 người tự làm được.
- Mở bán tính từ lần đăng đầu có hàng thật, dù sau đó gỡ rồi đăng lại. Đơn hoàn tất tính lúc giao hàng cho khách. Shop chưa đủ 24 giờ từ khi tạo hoặc 14 ngày từ lần mở đầu được đếm riêng, dù đã làm xong sớm. **0/0** là chưa đủ dữ liệu.
- Trung vị là mức ở giữa khi xếp thời gian từ ngắn đến dài. p95 là mốc mà ít nhất 95% lượt đã xong hoặc báo lỗi. Thời gian gồm cả chờ xử lý. Hỏi lại nằm trong số lượt xong. Token là lượng văn bản trợ lý xử lý đã ghi được, không phải số tiền.
- **Lượt vào shop và lượt mở đặt hàng** tính tối đa một lần mỗi bước, mỗi tab, mỗi shop và mỗi ngày Việt Nam. Bảng và JSON (`traffic`) cộng theo bốn giải pháp từ ngày có lượt đầu tiên của từng shop tới khi chạy. “—” nghĩa là chưa có số. API quản trị cho biết [ngày bắt đầu ghi và lượt xem sản phẩm](../../specs/038-shop-visits/spec.md#hợp-đồng-cho-web).
- **Tỷ lệ bỏ đặt hàng** ước tính trên tổng lượt mở và tổng đơn online tạo trong thời gian đã ghi, kể cả đơn hủy. Ví dụ 10 lượt mở, 3 đơn thì tỷ lệ là 70%. Nhiều đơn hơn lượt mở cho 0%, không có lượt mở thì hiện “—”. Một người mở nhiều tab, bot, quản trị viên tự xem hoặc mất lượt do mạng đều làm sai lệch số. Không suy ra số người riêng biệt.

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
