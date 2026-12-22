# Research: Khách hàng và đơn hàng tách theo từng shop

## R1. Truyền shop vào repository

- **Decision**: `StoreScope` là tham số đầu của từng hàm.
- **Rationale**: Cùng quy ước với T07a và T07b. Quên truyền là lỗi biên dịch.
- **Alternatives considered**: Gắn shop vào constructor thì phải tạo repository cho mỗi request.
  Row-level security của PostgreSQL chặn chắc hơn, nhưng cần đặt biến phiên trên connection pool và vai trò DB riêng.
  Để lại cho đợt gia cố sau T09b.

## R2. Lọc ở câu nào

- **Decision**: Câu đầu tiên dùng ID do người gọi đưa vào phải có `store_id`. Các câu sau đi theo ID vừa đọc và khóa ngoại ghép
  `(store_id, id)`. Mọi câu tìm bằng mã nghiệp vụ hoặc khóa chống trùng cũng phải có `store_id`.
- **Rationale**: Sau câu đầu, database đảm bảo bản ghi con cùng shop với cha. Thêm điều kiện lặp lại không bảo vệ gì thêm và test không phát hiện được khi nó mất.
- **Alternatives considered**: Lọc ở mọi câu. Dài hơn, và làm mờ câu nào thật sự giữ ranh giới.

## R3. Đăng ký và đăng nhập khách

- **Decision**: Service nhận shop từ resolver ở route. Repository không tự tìm `happyshop`.
- **Rationale**: Khi có địa chỉ theo shop, chỉ route phải đổi. Lỗi tìm shop trả 503 như các route công khai khác.
- **Alternatives considered**: Giữ `legacyStoreId` trong repository. Cách này giấu lựa chọn shop trong tầng dữ liệu.

## R4. Worker hết hạn

- **Decision**: Một worker quét theo ID trên mọi shop. Kết quả quét gồm shop và ID lượt giữ. Lệnh nhả nhận shop đó.
- **Rationale**: Con trỏ đi tiếp trước khi nhả, nên lượt lỗi không chặn lượt sau. Không cần cấu hình khi thêm shop.
- **Alternatives considered**: Một vòng quét cho mỗi shop. Phải đọc danh sách shop và lưu nhiều con trỏ, chưa cần ở quy mô hiện tại.

## R5. Khóa giữ hàng

- **Decision**: Giữ công thức `<checkoutKey>:item:<itemId>`.
- **Rationale**: Khóa đã duy nhất theo shop từ migration 0008.

## R6. Điều kiện lọc không bị test phát hiện khi bỏ

- **Kết quả ngày 2026-12-22**: không còn điều kiện nào. Bỏ lần lượt 30 chỗ gắn shop, cả 30 lần `storeScopeOrders.test.ts` đều đỏ.
- **Phạm vi**: các file `persistence/` đổi trong nhánh này, gồm điều kiện `store_id` và shop truyền qua Sequelize.
  Chưa bỏ thử cột `store_id` trong từng câu INSERT. Cột này còn mặc định `happyshop` tới T09b.
- **Cách làm**: xem [quickstart](quickstart.md#4-kiểm-từng-điều-kiện-lọc).
