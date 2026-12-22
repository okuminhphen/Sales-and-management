# Kế hoạch chuyển HappyShop thành nền tảng nhiều shop

Cập nhật 2026-12-19 · [Đã thử phần nháp riêng tư](studio-m1a.md) · Chưa mở bán đa shop

[PRD](prd.md) · [Quyết định cần chốt](README.md) · [Checklist](todo.md) · [ADR](../adr/0003-multi-store-platform.md)

## 0. Điều chỉnh sau [review](review-2026-12-19.md)

Ưu tiên tạo và chỉnh nháp theo tài khoản trước, chạy trên database thử độc lập. Tách phần tạo shop riêng tư của T10–11 và lưu nháp của T14 khỏi xuất bản T15. Chỉ phần này được làm trước M0 dữ liệu thật. Chưa bật đăng ký đại trà, quyền nhân viên, đồng bộ hoặc ghi vào catalog V2. Các mốc phía dưới áp dụng cho việc mở bán và chuyển dữ liệu. Đo pilot, duyệt ngân sách mô hình và xác nhận chủ cũ là điều kiện của các bước tương ứng.

| Bước đầu | Phụ thuộc | Bằng chứng |
| --- | --- | --- |
| S01 · Hợp đồng hồ sơ, cấu hình nháp | Bốn giải pháp đã xác định | Kiểm loại, bố cục, slug, khóa retry và trường thừa |
| S02 · M1a mở rộng riêng | S01 và baseline V2 thử | Migration có checksum, khởi động đúng registry, không thay dữ liệu gốc |
| S03 · API chủ shop | S02 | Hai chủ, nhiều shop, không đọc hoặc sửa nháp của nhau, retry, tranh chấp và rollback |
| S04 · Studio Web | S03 | Đăng nhập, tạo shop, mở lại, sửa và phát hiện bản đã đổi ở tab khác |
| S05 · Trợ lý chọn mẫu cục bộ | S04, dùng cấu hình v1 | Gợi ý giải pháp, xác nhận tạo, chọn một trong ba bố cục, xem sản phẩm mẫu, sửa và lưu. Thử trên Edge và khổ hẹp. |

## 1. Điều cần chứng minh trước

Một chủ shop không có kỹ năng thiết kế có thể đi từ mô tả đến bản xem thử phù hợp ngành. Một tài khoản mở hai shop không làm thông tin hai bên bị trộn. Đơn đầu tiên có thể hoàn tất và trừ tồn chính xác. Đây là ba bài kiểm tra độc lập. Bản đầu đưa cả bốn giải pháp và cả hai cách dựng trang vào pilot.

**Buổi review sản phẩm đầu tiên** dùng [minh họa tương tác](review.html) với bốn người bán giả định. Cho người thử dùng “Chọn giúp tôi” với Nếp, đổi hướng trình bày của Mây và kiểm giá theo dung lượng tại Volt. Thử mua giày, áo và điện thoại trong một đơn tại Góc Phố. Ghi lại bước gây nhầm lẫn giữa xem thử, lưu nháp và xuất bản. Chốt các chi tiết còn mở trong D1–D7 ở P0.0 trước khi chuyển dữ liệu kinh doanh.

## 2. Giai đoạn và điều kiện hoàn thành

| Mốc | Việc và phụ thuộc | Demo để được chuyển tiếp |
| --- | --- | --- |
| P0.0 · Chốt nhu cầu | T01–03. Chọn shop cũ, chốt chính sách nhận tiền, ngưỡng chi phí AI và dữ liệu dùng thử. | Duyệt bốn hành trình, hợp đồng và rủi ro. Có bản sao phục hồi được. |
| P0.1 · Tách shop | T04–09 sau P0.0. Làm trên DB thử, khóa đăng ký thật. Đưa HappyShop vào một shop, thêm một shop test. Phần schema (T04–T05) xong ngày 2026-12-22, làm trước P0.0 vì chưa có dữ liệu thật. | Hai shop dùng cùng mã hàng và một account nhưng tách quyền, truy vấn, cache, event. Báo cáo đối chiếu sạch. |
| P0.2 · Mở shop đầu tiên | T10–15 sau P0.1. Xuyên suốt tạo shop thời trang, đăng sản phẩm, lưu và xuất bản thủ công. | Link mở được từ trình duyệt khác. Nháp và bản khôi phục chỉ lên live khi owner xác nhận. |
| P0.3 · Kiểm chứng đa ngành | T16–18 sau P0.2. Thêm nội thất, điện tử và shop tổng hợp theo hồ sơ danh mục. | Sofa không cần size. Điện thoại thay dung lượng đổi giá. Cả bốn mẫu dùng cùng lõi bán hàng, giỏ hỗn hợp trong một shop. |
| P0.4 · Tạo với AI | T19–24 sau hợp đồng P0.0, cần P0.2 để áp dụng thật và P0.3 để nghiệm thu. | Xem ba hướng, chọn hộ, sửa một vùng, quay lại và lưu nháp. Tắt AI vẫn mở shop được. |
| P0.5 · Bán trọn vòng | T25–33 sau P0.2, hoàn tất với cả bốn giải pháp. | Giỏ hai tab, checkout, nhận tiền, bàn giao và báo cáo đúng. Lỗi/hủy/hoàn không treo tồn hoặc voucher. |
| P0.6 · Thử kín | T34–39 sau tất cả các mốc P0 trên. Chạy lại migration đầy đủ M0–M4 trên bản sao và thử quay lui. | Đủ bằng chứng chất lượng, không còn luồng thiếu phạm vi. Mở theo danh sách cho phép rồi mới cân nhắc tự đăng ký rộng. |
| P1 · Mở rộng | Sau review pilot. Tách từng dự án con cho thanh toán, giao hàng, tên miền, [kênh thứ hai](specs/sales-channels.md) và thu gọn M5. | Chọn ưu tiên theo nhu cầu người bán và dữ liệu pilot. Duyệt adapter, quy trình vận hành và chi phí riêng. |

Hồ sơ biểu mẫu, mock UI và fixture AI có thể làm song song khi đã cố định contract. Sau P0.2, luồng mua, agent và thêm ba giải pháp có thể triển khai song song. Các migration cùng schema, registry và thay đổi hợp đồng chung cần xếp tuần tự. Không đặt lịch phát hành khi chưa biết nguồn lực, dữ liệu cần chuyển và yêu cầu tích hợp thật.

**Luồng song song P0.** Phát hành riêng [landing tĩnh](../../apps/landing/README.md). Thử tải lại khi hệ thống bán hàng bị chặn. Sau P0.1, chuyển từng dòng trong [ma trận kế thừa](specs/online-retail.md) sang scope shop, kiểm cả VNPay riêng và giỏ đa ngành trước khi mở pilot. Các chức năng cũ đang chạy phải vượt regression trên cả bốn giải pháp.

## 3. Nghiệm thu xuyên suốt

| Bài thử | Bằng chứng cần lưu |
| --- | --- |
| A · Mây và Nếp có cùng SKU, slug sản phẩm, voucher và checkoutKey | Cùng tài khoản chuyển shop và mở hai tab. Kiểm URL, API, profile, kho, báo cáo, phòng Socket.IO, cache, ảnh, worker và AI. Cố tình tráo ID ở từng lớp phải bị chặn. |
| B · Agent bằng tiếng Việt | 4 giải pháp × 5 đầu bài gồm xác định rõ, mơ hồ, thiếu ảnh, chọn hộ và yêu cầu sửa. Lưu phương án, lý do, khác biệt và đánh giá của chủ shop. Thêm ca đầu ra sai, bịa giá, quá hạn và mất quyền. |
| C · Vòng đời nháp | Chủ shop đang bán R1. Tạo R2 bằng AI, sửa tay ở tab khác, nhận phản hồi muộn. Không mất dữ liệu, chỉ phiên hợp lệ được áp dụng. Gỡ và khôi phục trang không làm thay đổi đơn. |
| D · Một đơn thật trong môi trường thử | Hai khách cùng mua SKU cuối. Kiểm 1 hold, 1 payment, 1 lần trừ tồn. Đối chiếu hủy, xác nhận sau hạn, IPN lặp, hoàn tiền và số báo cáo. |
| E · Chuyển giao | Kiểm đủ [M0–M4](database.md), so sánh đúng hàng, tiền, tồn, quyền và lịch sử. Kiểm link cũ và callback đến trễ. Có biên bản thử phục hồi theo revision. |
| F · Landing | Nạp trang từ host tĩnh khi Web, API, AI và PostgreSQL không truy cập được. Kiểm đủ bốn ví dụ và không phát sinh request đến dịch vụ kinh doanh. |
| G · Shop tổng hợp | Thay danh mục, lọc và mua nhiều loại SKU trong một đơn. Nhận callback đúng shop, kiểm tồn, báo cáo và các tính năng V2 theo ma trận. |

## 4. Lệnh và rào chắn khi triển khai

Từ root sau khi có code. Lệnh V2 xác thực baseline chính thức của revision tương ứng. Lệnh đọc DBML đề xuất nằm trong [database.md](database.md).

```powershell
npm run db:v2:validate
npm run test:db:v2
npm run typecheck
npm run test:unit --workspace @sales/api
npm run test:integration --workspace @sales/api
npm run test --workspace @sales/web
npm run build
```

Kiểm tra integration có thực sự chạy với PostgreSQL/Redis hay bị skip. Chỉ bật các cờ test DB trên database có hậu tố `_test` theo [quy ước dự án](../database.md). Web chạy Vitest và kiểm tra trình duyệt thủ công theo ma trận trên. Với Python dùng môi trường của `apps/ai-service`.

```powershell
Set-Location apps/ai-service
.venv\Scripts\python.exe -m ruff check .
.venv\Scripts\python.exe -m mypy app
.venv\Scripts\python.exe -m pytest
```

Chạy lại `npm test` từ root trước bàn giao. Lưu kết quả, dữ liệu kiểm thử tổng hợp, những ca bị bỏ qua và lý do. Không thêm dependency, sửa CI, đổi API cũ hay thực hiện migration thật trong giai đoạn review thiết kế.

## 5. Phát hành và dừng

- Pilot tuần tự từ shop cũ tới một shop nội thất, một shop điện tử, một shop tổng hợp và nhóm người bán được mời. Thực hiện [đo lường PRD](prd.md). Chạy thử riêng khả năng tạo trang không dùng AI.
- Dừng mở rộng ngay khi có truy cập chéo shop, tự xuất bản, sai số đối soát, thanh toán không định tuyến được hoặc mất dữ liệu. Cô lập luồng lỗi, giữ xử lý callback an toàn và truy vết bằng request ID.
- Nếu agent vượt ngân sách hoặc chất lượng thấp, tắt riêng lượt tạo mới, giữ bản đã lưu và trình sửa tay. Nếu có vấn đề về mẫu, phục hồi revision theo shop. Nếu sai schema, dùng quy trình M0–M5 theo thời điểm đã có ghi mới hay chưa.
- Trước khi vận hành thật, chủ sản phẩm chốt các chi tiết còn mở trong D1–D7, người phụ trách kỹ thuật duyệt báo cáo cách ly dữ liệu và khôi phục, vận hành xác nhận có người xử lý tiền chưa rõ và đơn quá hạn. Mỗi giai đoạn cần bằng chứng, không mặc định đã đạt khi checklist được tạo.
