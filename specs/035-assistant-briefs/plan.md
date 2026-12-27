# Kế hoạch đo

- Tách hàm dựng yêu cầu khỏi phần đọc SQL. Dùng đúng hàm của worker trên dữ liệu giả, gồm shop không có danh mục lẫn sản phẩm và shop có hàng. Studio thường tạo sẵn danh mục. Ca trống chủ ý kiểm trường hợp biên.
- Chạy tay bằng TypeScript, chỉ gọi hai đường nội bộ ở máy thử. Dùng bộ kiểm đầu vào và kết quả của API. Cố định trang gốc khi sửa. Không đo xác thực, hàng đợi, giao dịch hoặc trình duyệt trong thời gian Gemini. Kiểm riêng phần đó bằng test API và [buổi thử](../../docs/platform/pilot-guide.md).
- Đo 20 × 2, giữ nguyên dữ liệu, viết test đỏ, sửa, đo 20 × 3 rồi 8 × 1. Dành tối đa ba lần gọi trong 40 giây cho yêu cầu đầu, một lần thử lại 503 và một lần sửa đầu ra nếu đủ ngân sách token.
- Sau lần đo giữ kín, dùng tám bài đã lộ làm bộ hồi quy. Đo bản cuối với tên đợt mới để giữ nguyên kết quả chính thức.
- Tách kết quả thô và số tổng hợp. Lưu cục bộ từng yêu cầu và câu trả lời, không lưu header xác thực. Không dùng mô hình để chấm.

## Constitution Check

Dữ liệu giả theo từng shop, test trước, không ghi giá hay kho, không thêm thư viện hoặc thay schema. Phần dựng yêu cầu không phụ thuộc lớp lưu trữ. Chạy thường không cần Gemini. Cập nhật bằng chứng và giữ T37 mở.

## Complexity Tracking

Không có ngoại lệ.
