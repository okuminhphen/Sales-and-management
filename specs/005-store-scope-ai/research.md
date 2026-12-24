# Research: AI chỉ dùng dữ liệu của một shop

## R1. API gửi shop bằng tham số `storeId` trên URL nội bộ

- **Decision**: Cả ba endpoint của AI nhận `storeId` trong query và bắt buộc có.
- **Rationale**: Body của `/chat` là contract dùng chung với trình duyệt (`contracts/chatbot-agent.v1.json`). Thêm shop vào đó thì trình duyệt
  gửi được shop. AI bản cũ bỏ qua tham số lạ, nên triển khai API trước là an toàn.
- **Alternatives considered**: Header riêng: không hiện trong OpenAPI rõ như query. Mặc định `happyshop` khi thiếu: che lỗi quên truyền shop.

## R2. Một collection Qdrant, lọc theo `store_id`

- **Decision**: Giữ `catalog_products_v1`. Mỗi điểm thêm `store_id` dạng chuỗi, có payload index loại tenant. Tìm và xóa đều lọc theo shop.
- **Rationale**: Đây là cách Qdrant khuyên dùng khi có nhiều tenant nhỏ. Lọc trong lúc tìm nên shop ít hàng vẫn đủ kết quả. Mã sản phẩm duy nhất
  trên mọi shop nên giữ nguyên mã điểm.
- **Alternatives considered**: Một collection cho mỗi shop: tốn tài nguyên khi có hàng nghìn shop. Lọc sau khi tìm: shop lớn chiếm hết kết quả.
- **Dữ liệu cũ**: điểm không có `store_id` không khớp bộ lọc nên không lộ. Chạy `sales-ai-sync-catalog` để ghi lại.

## R3. Làm theo trạng thái trong PostgreSQL, không theo loại thông báo

- **Decision**: Mọi thông báo đều đọc lại sản phẩm theo shop. Còn bán thì ghi, không còn bán thì xóa.
- **Rationale**: Thông báo có thể trùng hoặc sai thứ tự. Bản cũ xóa theo thông báo `deleted` tới muộn, và để lại sản phẩm đã ẩn.
- **Giới hạn**: hai thông báo của cùng sản phẩm xử lý song song có thể ghi vector cũ hơn. Kết quả vẫn đúng shop và đúng giá, vì mỗi lần trả lời đều đọc
  lại sản phẩm từ PostgreSQL. Chỉ thứ hạng lệch tới lần cập nhật sau.

## R4. Hàng cách ly riêng, lỗi tạm thời thử lại sau khoảng chờ

- **Decision**: Thông báo hỏng được gửi sang `ai.catalog-indexer.quarantine` kèm lý do, rồi mới xác nhận với hàng đợi chính. Lỗi khác chờ 5 giây rồi trả lại hàng đợi.
- **Rationale**: Gửi trước, xác nhận sau thì không mất thông báo. Giữ nguyên khai báo hàng đợi chính, vì RabbitMQ từ chối khai báo lại với tham số khác.
- **Alternatives considered**: Dead-letter exchange của hàng đợi: phải xóa và tạo lại hàng đợi đang chạy. Giới hạn số lần thử với lỗi tạm thời: mất
  thông báo khi nhà cung cấp AI ngừng lâu.

## R5. Hành vi khách theo hồ sơ của shop

- **Decision**: Lọc `customers.store_id`. Giỏ, đơn và lượt xem nối với hồ sơ này qua khóa ngoại cùng shop từ migration 0008.
- **Rationale**: Một tài khoản có một hồ sơ khách ở mỗi shop.

## R6. TF-IDF và cache

- **Decision**: Không đổi thuật toán. Bảng từ được dựng cho mỗi câu hỏi từ danh sách sản phẩm đã lọc theo shop, nên không trộn. Chưa có cache.
- **Khi thêm cache**: khóa phải có shop.

## R7. CI chạy test PostgreSQL của AI

- **Phát hiện ngày 2026-12-24**: test AI đọc PostgreSQL luôn bị bỏ qua trong CI, nên một migration đổi bảng có thể làm hỏng AI mà CI vẫn xanh.
- **Decision**: job `infrastructure-integration` chạy thêm hai file test này trên schema do chính nhánh đó tạo ra.

## R8. Kết quả kiểm chứng

- **Chuỗi thật ngày 2026-12-24**: `happyshop` và một shop mới cùng tạo sản phẩm tên giống nhau. Sự kiện đi qua worker, RabbitMQ 4.3, bộ lập chỉ mục
  và Qdrant 1.19. Hai điểm ghi đúng shop. Chat qua API chỉ trả sản phẩm của `happyshop`, chat với shop kia chỉ trả sản phẩm của shop kia, shop không
  tồn tại trả rỗng. Vector và câu trả lời là giả, chưa gọi Gemini thật.
- **Cố tình làm sai 8 kiểu**: bỏ lọc shop khi tìm, khi xóa, ở danh sách sản phẩm, ở hành vi khách; tin loại sự kiện `deleted`; bỏ sự kiện khi lỗi tạm thời;
  đồng bộ một shop; cho `storeId` mặc định. Test đều đỏ.
