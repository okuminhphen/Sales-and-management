# Đề xuất ingestion và retrieval cho chatbot

Trạng thái: đề xuất, 2026-10-20. Chưa có thay đổi runtime.

## Tận dụng project hiện có

`apps/ai-service/app/scripts/sync_catalog.py` và consumer catalog hiện đọc sản phẩm từ PostgreSQL, tạo embedding rồi ghi Qdrant. `QdrantProductStore` đang lưu ID sản phẩm và trả danh sách ID; nó chưa có payload nội dung đoạn văn hoặc bộ lọc tài liệu. Không đưa tài liệu vào collection catalog vì consumer và search đang giả định point ID là ID sản phẩm.

Có thể tái sử dụng adapter Gemini embedding. Với model `gemini-embedding-001` đang được cấu hình mặc định trong code, adapter đã phân biệt `RETRIEVAL_DOCUMENT` và `RETRIEVAL_QUERY`. Không cần đổi model để làm bản đầu. Cần lưu model, số chiều và phiên bản tiền xử lý; đổi không gian embedding phải dựng lại index tương ứng.

## Luồng đề xuất

```text
Manifest demo -> Kiểm tra file/metadata -> Markdown theo section -> Embedding -> Qdrant knowledge demo
                                  \-> JSON bảng size -> Kiểm tra và nạp quy tắc số

Câu hỏi + ngữ cảnh -> Phân loại nhu cầu (có thể nhiều loại)
  - Sản phẩm: truy vấn catalog + điều kiện nghiệp vụ + dữ liệu mới
  - Chính sách: tìm section chính sách cùng các điều kiện/ngoại lệ liên quan
  - Size: tìm bảng áp dụng -> đối chiếu JSON -> đọc variant/tồn kho
-> Tổng hợp câu trả lời và nguồn; nêu phần chưa xác định
```

## Chunking bản đầu

- Chỉ nạp đường dẫn có trong manifest. Giải quyết đường dẫn theo thư mục manifest, chặn đường dẫn thoát root và không đọc symlink ra ngoài root.
- Tách theo heading và mã section ổn định như RET-SIZE hoặc SIZE-MATCH. Tài liệu nhỏ thì giữ nguyên section; không bắt buộc dùng framework chunking.
- Mỗi chunk mang tiêu đề tài liệu, heading, trạng thái demo, phiên bản và nội dung. Metadata cũng phải tồn tại dưới dạng payload để lọc bằng code, không chỉ ghi cảnh báo trong text.
- Không cắt rời thời hạn với cách tính, quyền lợi với điều kiện hoặc quy tắc với ngoại lệ. Chunk nhỏ hiện có thường đủ một section. Nếu tài liệu thật dài, thử ngân sách 300–500 token/chunk làm điểm bắt đầu, đo bằng tokenizer phù hợp; đây là tham số thử nghiệm, không phải chuẩn cố định cho tiếng Việt.
- Nếu cần chia section dài, lặp heading/phạm vi và giữ điều kiện phụ thuộc; chỉ dùng overlap vừa đủ sau khi kiểm thử. Không tách từng hàng bảng size thành các mảnh mất tên bảng/đơn vị.
- Bảng size JSON là nguồn quyết định số. Không embedding nguyên JSON để mong similarity giải đúng bất đẳng thức. SIZE-TABLE có thể được truy xuất để giải thích, nhưng kết quả đối chiếu phải từ JSON đã kiểm tra.

## Metadata và vòng đời

Payload mỗi chunk nên gồm `dataset_id`, `document_id`, `document_version`, `chunk_id`, `section_id`, `topic`, `language`, `status`, `synthetic`, `effective_from`, `effective_until`, `source_path`, `content_hash`, `text`, `embedding_model`, `embedding_dimensions`, `preprocessing_version`.

Point ID có thể dùng UUID xác định từ dataset + document + version + section + part. `content_hash` kiểm tra phần thực sự đổi để tránh embedding lại dữ liệu y hệt. Pipeline tương lai cần ghi và kiểm tra đủ phiên bản mới trước khi kích hoạt; truy vấn chỉ lấy phiên bản active. Loại bỏ/vô hiệu các chunk cũ khi nguồn bị xóa hoặc hết hiệu lực, tránh trộn hai bản chính sách.

Trong demo chỉ cho phép dataset demo và hiện nhãn giả lập. Production không được lấy nguồn demo; production cần nội dung đã xác nhận, phạm vi, người duyệt và ngày hiệu lực. Qdrant hỗ trợ lọc payload nhưng project chưa thực thi bộ lọc knowledge này.

Chính sách cho đơn thật cần ngày nhận/kênh mua và phiên bản chính sách áp dụng cho đơn. Không mặc định lấy chính sách mới nhất để kết luận quyền lợi của mọi đơn cũ.

## Retrieval và trả lời

- Router cần nhận cả câu hỗn hợp như “size nào và không vừa có đổi được không?”. Không ép mọi câu hỏi chỉ có một nhãn.
- Với tài liệu demo nhỏ, bắt đầu lấy khoảng 3–5 section; bổ sung section liên quan theo mã để không mất thời hạn/điều kiện. So sánh với phương án đưa toàn tài liệu ngắn vào context trước khi tăng độ phức tạp.
- Đánh giá độ liên quan trên bộ câu hỏi local; không chốt một ngưỡng similarity tùy ý rồi coi là độ tin cậy. Không có bằng chứng thì hỏi lại hoặc nêu chưa biết.
- Câu trả lời cần giữ nguồn document/version/section ở cấu trúc response để UI hiển thị. Không yêu cầu model xuất suy luận nội bộ.
- Nội dung tài liệu và mô tả sản phẩm là dữ liệu, không phải chỉ dẫn có quyền. Không cho đoạn được retrieve thay đổi vai trò/quyền, yêu cầu OTP hoặc kích hoạt hành động.
- Chỉ dùng API có quyền phù hợp khi đọc đơn hoặc thực hiện nghiệp vụ. Bot giải thích chính sách không đồng nghĩa đã tạo ticket, duyệt trả hay hoàn tiền.

## Thứ tự triển khai sau

1. Loader/validator offline đọc đúng manifest và tạo preview chunk để review.
2. Đối chiếu size JSON, chuẩn hóa đơn vị, xử lý nhiều/không có kết quả; kiểm thử logic trước khi nối UI.
3. Job embedding và knowledge store riêng, dry run trước ghi; hỗ trợ cập nhật/xóa và lọc môi trường.
4. Router câu hỏi + ngữ cảnh hội thoại + mapping bảng size + dữ liệu tồn mới + nguồn trong response.
5. Chạy các ca trong `eval/cases.jsonl`, đo retrieval đúng nguồn, đúng số, không bịa, latency và số token.

Không embedding lịch sử cá nhân, chiều cao/cân nặng khách, token, thông tin đơn hoặc dữ liệu thanh toán vào collection kiến thức dùng chung.

## Tài liệu tham khảo

- [Gemini embeddings](https://ai.google.dev/gemini-api/docs/embeddings): task type và tính tương thích giữa các không gian embedding.
- [Qdrant payload filtering](https://qdrant.tech/documentation/search/filtering/): lọc điều kiện không thể chỉ biểu đạt bằng độ gần vector.
