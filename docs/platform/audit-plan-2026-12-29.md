# Kế hoạch sau kiểm tra HappyShop ngày 29/12/2026

[Biên bản và bằng chứng](evidence/audit-2026-12-29.md) · [Tiến độ T37–T39](todo.md#thử-kín-và-phát-hành) · [Phiếu thử](pilot-guide.md)

**Ưu tiên hiện tại** là hoàn thiện đường thử từ mở shop, thêm sản phẩm và ảnh đến khi một khách đặt và một nhân viên bàn giao được đúng một đơn. Đã triển khai và kiểm thử cục bộ 8 hạng mục kỹ thuật. Antigravity CLI sửa web và Nginx, Codex review và kiểm tra tích hợp. R07 chờ người tham gia. Dấu hoàn thành dưới đây áp dụng cho mã nguồn và kiểm tra cục bộ. Xem [kết quả và điều kiện còn lại trước khi phát hành](evidence/r01-r09-2026-12-29.md).

## Đợt 1 · Kết quả kiểm tra ổn định và giá bán rõ ràng

- [x] **R01 · Codex · A11 · Nhỏ.** Sửa `databaseV2TargetGuard.test.ts` và `schema-validator.test.cjs` để kỳ vọng trên cùng LF, xác nhận thao tác xóa quan hệ thực sự thay đổi fixture. Chạy cả CRLF và LF. Đạt khi đủ 12 + 7 test qua và sửa nội dung thật vẫn bị phát hiện. Giữ nguyên manifest.
- [x] **R02 · Antigravity · Web · Vừa.** Cô lập cấu hình Vitest khỏi URL API cá nhân. Chạy lại `storeAdmin`, `shopPreview`, `shopStorefront` và `studioEditor` ở máy có và không có biến Vite. Kiểm tra thời điểm nhận thông báo từ iframe, giữ kiểm tra đúng nguồn và đúng cửa sổ. Đạt khi 3 lần chạy liền và toàn bộ suite đều qua, không gọi backend thật.
- [x] **R03 · Codex · A07–A08 · Vừa.** Viết test đỏ cho giá SKU, giá gốc và tổng vượt DECIMAL trong `productSpec`, `quoteCheckout`. Chặn giá bán làm tròn xuống 0 đồng khi đăng hàng, vẫn cho phép đơn 0 đồng do voucher. Trả lỗi đầu vào cho tổng quá giới hạn, không ghi đơn hay giữ tồn. Kiểm giá cũ trước khi áp chính sách. Kiểm riêng năm 0000 ở `sales-report.service.ts` bằng test HTTP và PostgreSQL.

**Kiểm tra đợt 1** — Chạy test API, web, schema, typecheck và build. So sánh một đơn tiền mặt bình thường, một đơn miễn phí hợp lệ và một đơn bị từ chối. Không bắt đầu bằng việc thay checksum, bỏ test hoặc tăng thời gian chờ chung.

## Đợt 2 · Chuẩn bị T37

- [x] **R04 · Codex và Antigravity · A01–A02 · Vừa.** Truyền hai cờ Vite qua `release-images.yml` với mặc định tắt. Rà giới hạn multipart tại `apps/web/nginx.conf` và proxy ngoài. Thử hai bản build bật và tắt. Bản bật phải vào được Studio, ảnh hợp lệ 2 MiB và đúng 5 MiB đi qua, ảnh quá 5 MiB bị API từ chối rõ ràng. Không nâng hạn mức tệp nghiệp vụ.
- [x] **R05 · Codex · A03 · Vừa.** Thêm worker dọn ảnh có điều kiện vào hai manifest Compose, hướng dẫn cho Windows và test `worker-wiring.test.cjs`. Kiểm bằng provider giả với hai shop, ảnh đang dùng, ảnh bỏ dở và lỗi tạm thời. Chỉ xóa tệp hết tham chiếu, chạy lại an toàn, hàng đợi giảm. Thử Cloudinary riêng khi đã có môi trường thử được phép.
- [x] **R06 · Codex · A04 · Vừa.** Tách tác vụ xóa dữ liệu quá hạn khỏi khả năng gọi mô hình. Dùng chung hàm dọn, có lịch chạy và cảnh báo khi dừng. Lọc `expires_at` trong cả hai nhánh phiên và lượt của `read-pilot.ts`. Thử ở trước, đúng và sau hạn 7 ngày khi tắt AI. Phiên hết hạn không còn trong báo cáo, tác vụ xóa hết nội dung, bản nháp đã áp dụng còn nguyên.

**Kiểm tra đợt 2** — Sau R02–R06, dùng hai cửa sổ cho chủ shop và khách. Tạo shop bằng mẫu, tải ảnh, mở bán, đặt đơn tiền mặt giả lập, giao hàng và kiểm báo cáo. Lặp lại với AI khi được bật. Bằng chứng gồm kết quả trên màn hình hẹp và desktop, trạng thái đơn, tồn, voucher và file JSON đã loại shop nội bộ. Nếu thử chỉ trên Vite, vẫn kiểm bản Docker trước T38.

## Đợt 3 · Thử với người thật và chuẩn bị T38

- [ ] **R07 · Sản phẩm và Codex · A10 · Sau đợt 2.** Đã chuẩn bị [bảng ghi 20 buổi](pilot-observations.csv). Đọc PRD cùng hai chủ shop riêng. Sau đó thử với 20 người mới, mỗi ngành 5 người. Mục tiêu là 16/20 tự làm, trung vị không quá 5 phút và ít nhất 60% phiên giữ bản trong hai lượt sửa. Lưu số mỗi buổi trước khi phiên bị xóa. Báo cáo riêng phần chưa đo được. Chỉ tính mục tiêu mở bán 50% trong 24 giờ trên nhóm đủ điều kiện có SKU thật.
- [x] **R08 · Codex · A05–A06 · Vừa.** Kiểm production lúc AI lỗi ngay từ đầu, API và web vẫn phải phục vụ mua hàng, AI báo không khả dụng. Ghi rõ `docker compose --env-file .env.production -f compose.production.yml exec -T api npm run --silent ops:check:prod` trong runbook. Kiểm đúng project, thử cảnh báo mã 1, 2 và container dừng. Bổ sung cách chạy worker đối soát khi diễn tập VNPay ở Windows.
- [x] **R09 · Codex · A09 · Vừa.** Phân biệt không có việc với vừa bỏ qua, xử lý theo lô có giới hạn để không lặp nóng khi toàn đơn chờ tiền. Test 600 lượt bỏ qua rồi 1 đơn cần hủy, hai shop, nhiều dòng hàng và giao dịch về trễ. Không nhả hàng đang chờ tiền. Đo thời gian và số truy vấn, phân loại lý do cảnh báo trước khi thay ngưỡng.

**Kiểm tra trước T38** — Chạy đủ PostgreSQL, Redis, RabbitMQ, diễn tập khôi phục và đối chiếu revision 19. Kiểm thông báo, Cloudinary, Gemini và VNPay trên môi trường phù hợp trước khi dùng từng tích hợp thật. Không nhận tiền khi chưa kiểm đối soát và hoàn. Cần quyết định phát hành riêng. Mở từng shop, dừng nếu sai tiền, sai tồn, lẫn dữ liệu hoặc tự xuất bản.

**T39** — Đo lại đơn hoàn tất sau 14 ngày cho từng nhóm đủ tuổi. Quyết định sửa, mở rộng hoặc dừng. Chọn đối tác giao hàng, tên miền và kênh bán ngoài sau khi có số liệu. Không đưa PL-10 và PL-11 vào đợt xử lý lỗi này.
