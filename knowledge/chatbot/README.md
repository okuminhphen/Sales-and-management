# Nguồn kiến thức chatbot HappyShop

Ngày tạo: 2026-10-20. Trạng thái: bộ dữ liệu giả lập do AI tạo theo yêu cầu của chủ project.

## Mục đích và phạm vi

Chuẩn bị dữ liệu cho ba nhu cầu: tư vấn sản phẩm, giải thích chính sách đổi trả và gợi ý size. Toàn bộ nội dung trong `demo/` là giả lập, không phải chính sách được HappyShop công bố hoặc bảng số đo của nhà cung cấp.

Folder này hiện chỉ chứa dữ liệu và thiết kế ingestion. Chưa có loader, chunker, embedding job hoặc thay đổi chatbot runtime. Các trường trong manifest là hợp đồng đề xuất cho loader tương lai, chưa được code thực thi.

## Các file

| File | Vai trò |
| --- | --- |
| [demo/policies/returns.md](demo/policies/returns.md) | Chính sách giả lập: thời hạn, điều kiện, đổi size, hàng lỗi, phí và hoàn tiền |
| [demo/sizing/size-guide.md](demo/sizing/size-guide.md) | Cách hỏi thông tin, đọc bảng size và xử lý trường hợp chưa rõ |
| [demo/sizing/size-charts.json](demo/sizing/size-charts.json) | Bảng khoảng chiều cao/cân nặng có cấu trúc; nguồn số liệu chuẩn cho demo |
| [demo/manifest.json](demo/manifest.json) | Danh sách nguồn được phép đọc trong chế độ demo và metadata |
| [eval/cases.jsonl](eval/cases.jsonl) | Tình huống và kết quả kỳ vọng cho bước kiểm thử sau |
| [ingestion-plan.md](ingestion-plan.md) | Đề xuất chunking, indexing, retrieval và cập nhật phiên bản |

## Cách sử dụng trước mắt

1. Đọc chính sách và bảng size để review nội dung demo.
2. Khi triển khai ingestion, chỉ đọc các nguồn được manifest liệt kê; không quét toàn repo.
3. Dùng môi trường/collection demo riêng. Giao diện demo cần ghi rõ dữ liệu giả lập.
4. Với câu hỏi size, xác định sản phẩm và bảng áp dụng trước khi đối chiếu số liệu bằng code.
5. Dùng bộ câu hỏi trong `eval/` để kiểm tra retrieval và hành vi trả lời riêng biệt.

Giá, biến thể, sản phẩm và tồn khả dụng phải lấy từ API/PostgreSQL hiện có. Không chép các giá trị biến động đó vào tài liệu chính sách.

## Kết nối bảng size với catalog thật

Bảng mẫu áp dụng cho một sản phẩm hư cấu `demo-tee-regular-001` (áo thun unisex người lớn, form regular). Danh sách `product_ids` đang rỗng vì chưa có lựa chọn sản phẩm thật trong database. Không được tự động áp dụng bảng này cho mọi áo thun hoặc suy ra mapping từ tên sản phẩm.

Để thử với một sản phẩm local có thật, người triển khai cần chọn ID sản phẩm, xác nhận nó là dữ liệu thử nghiệm và gắn rõ ID vào bảng demo. Việc này không được làm bảng trở thành dữ liệu nhà cung cấp đã kiểm chứng.

## Khi chuyển sang sử dụng thật

Tạo nguồn mới với nội dung shop/nhà cung cấp xác nhận; bổ sung người duyệt, ngày hiệu lực, phạm vi áp dụng và mapping sản phẩm. Không chỉ đổi nhãn `demo` thành `approved` trên dữ liệu giả. Production cần loader và retrieval kiểm tra các thông tin này ở server, đồng thời loại nguồn demo và phiên bản hết hiệu lực.
