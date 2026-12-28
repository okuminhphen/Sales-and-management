# Đọc số đo đợt thử với chủ shop

Người điều phối chạy `npm run pilot:report` hoặc `npm run --silent pilot:report -- --json` để lưu số theo [PRD §4](../../docs/platform/prd.md). Lọc ngày **tạo shop** bằng `--from`, `--to` (YYYY-MM-DD, trọn ngày Việt Nam). Theo dõi cả nhóm đến lúc chạy để đủ thời gian quan sát. Luôn bỏ shop cũ và các địa chỉ trong `--exclude`. Báo tổng và bốn giải pháp, cả tử/mẫu, mẫu rỗng là chưa đủ dữ liệu.

- Từ tạo đến revision đầu tiên có nguồn manual hoặc agent. Đếm shop và trung vị chung, riêng mỗi cách. Bỏ bản khởi tạo và khôi phục. Đây là số gần đúng vì thiếu lúc chọn cách tạo và lúc ưng ý. Người quan sát vẫn ghi giờ và trợ giúp.
- Mẫu là mỗi phiên còn lưu có phương án, kể cả bỏ dở và xóa nháp. Đạt khi có bản áp dụng và tối đa hai yêu cầu refine gửi trước khi dùng, kể cả lỗi và hỏi lại vì chủ đã tốn lượt.
- Gợi ý tính theo phương án ban đầu. Khi đúng một phương án trong phiên khớp bản lưu, lần theo `parent_candidate_id` trong cùng shop và phiên đến bản gốc để đọc `recommended`. Bản sửa luôn mang cờ false. Không khớp, khớp nhiều bản hoặc không tìm được gốc thì ghi “chưa xác định”. Không suy ra nút chọn hộ.
- Lệnh publish thành công đầu tiên trong 24 giờ từ tạo, trên nhóm đã đủ 24 giờ. Studio kiểm hàng thật lúc đăng. Gỡ và đăng lại không đặt lại đồng hồ.
- Đơn completed đầu tiên theo fulfilled_at từ lần đăng đầu đến hết 14 ngày, trên nhóm đã mở đủ 14 ngày. Bàn giao mới ghi mốc này, thời gian đặt và sửa đơn không chứng minh đã giao.
- Đếm lượt thành công, trong đó có hỏi lại, lỗi theo mã và token đã ghi. Đo từ gửi tới kết thúc với lượt thành công hoặc lỗi, trung vị và p95 theo hạng làm tròn lên. Không quy tiền.

Chỉ in số gộp. Báo rõ dữ liệu trợ lý chỉ còn 7 ngày và các số chưa ghi nhận. Không đổi cách lưu.
