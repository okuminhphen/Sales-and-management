# HappyShop Constitution

Bản này gom các quy tắc đã áp dụng trong `docs/` thành các điều bắt buộc khi viết spec, plan, tasks và review.
"PHẢI" là điều kiện để merge. "NÊN" cho phép làm khác khi plan ghi rõ lý do.

## Core Principles

### I. Dữ liệu của shop nào ở yên shop đó (KHÔNG THƯƠNG LƯỢNG)

- Mọi lệnh đọc, đếm, khóa, ghi và phát sự kiện trên dữ liệu của shop PHẢI nhận phạm vi shop từ server.
  Client không tự khai shop trong body, query hoặc JWT.
- Dữ liệu của shop khác PHẢI trả lời giống dữ liệu không tồn tại.
- Mỗi luồng PHẢI có test chạy hai shop cùng mã, cùng khóa và chứng minh dữ liệu shop kia không đổi.

Lý do: một lỗi lọc thiếu làm lộ khách hàng hoặc bán nhầm kho của người khác, và không phát hiện được khi chỉ có một shop.

### II. Test viết trước

- Thay đổi hành vi PHẢI bắt đầu bằng test đỏ đúng lý do, rồi mới sửa code.
- Luồng có transaction, khóa hoặc phân quyền PHẢI có integration test trên PostgreSQL thật.
- Test bị bỏ qua PHẢI được ghi rõ số lượng và lý do trong PR.

Lý do: test viết sau chỉ xác nhận lại đoạn code vừa viết.

### III. Tiền và kho luôn khớp

- Tiền dùng chuỗi `DECIMAL`, ID dùng chuỗi `BIGINT`. Không dùng số thực để tính tiền.
- Lệnh thay đổi nhiều bảng PHẢI chạy trong một transaction, khóa theo thứ tự đơn, voucher, thanh toán, tồn kho, giữ hàng.
- Lệnh có thể gửi lại PHẢI có khóa chống trùng. Khóa đó chỉ có nghĩa trong shop, trừ mã gửi cho nhà cung cấp.
- Không gọi dịch vụ ngoài khi đang giữ khóa. Sự kiện PHẢI ghi vào outbox trong cùng transaction.

Lý do: bán vượt tồn hoặc ghi tiền hai lần khó sửa hơn nhiều so với từ chối một lệnh.

### IV. Phụ thuộc hướng vào trong

- `application` không import Express, Sequelize, `persistence` hoặc `interfaces`.
- Route chỉ kiểm dữ liệu vào, gọi service và đổi kết quả sang HTTP. Service trả union `kind`.
- Chọn cách đơn giản nhất đáp ứng spec. Thêm tầng hoặc thư viện mới PHẢI nêu lý do trong plan.

Lý do: nghiệp vụ test được không cần máy chủ, và thay adapter không phải viết lại luật.

### V. An toàn theo mặc định

- Quyền PHẢI đọc lại từ database ở mỗi yêu cầu. Thiếu shop, thiếu quyền hoặc sai schema thì từ chối.
- Không đưa secret, mật khẩu, OTP hoặc dữ liệu cá nhân vào Git, log hay dữ liệu test.
- Lỗi hạ tầng trả `*_unavailable` và PHẢI được ghi lại bằng `reportDependencyFailure`, không lộ chi tiết cho người gọi.

Lý do: hệ thống giữ thông tin khách và tiền của nhiều chủ shop độc lập.

### VI. Tài liệu đi cùng thay đổi

- Hành vi đổi thì spec và tài liệu liên quan PHẢI đổi trong cùng PR.
- Quyết định khó đảo ngược PHẢI có ADR.
- Báo cáo chỉ nêu điều đã chạy và kết quả thật. Phần chưa kiểm PHẢI ghi là chưa kiểm.

Lý do: người vào sau đọc tài liệu trước khi đọc code.

## Ràng buộc kỹ thuật

- PostgreSQL là nguồn dữ liệu chuẩn. Redis, Qdrant và RabbitMQ dựng lại được từ đó.
- Schema chỉ thay bằng migration có checksum. Không sửa migration đã merge.
- Test ghi dữ liệu chỉ chạy trên database có hậu tố `_test`.
- TypeScript strict, không thêm `any` hoặc `@ts-nocheck`. Python qua Ruff và Mypy strict.

## Quy trình và cổng chất lượng

1. Tính năng nhiều bước đi theo spec, plan, tasks trong `specs/NNN-ten/`. Sửa nhỏ không cần bộ này.
2. Nhánh tạo từ `develop`, commit theo Conventional Commits, mỗi PR một mục tiêu.
3. PR chỉ merge khi CI xanh và người sở hữu repo đồng ý.
4. Spec trong `docs/specs/` mô tả hành vi đang chạy và được cập nhật khi thay đổi hoàn tất.

## Governance

- Khi tài liệu khác mâu thuẫn với bản này, bản này được ưu tiên cho tới khi được sửa.
- Sửa đổi đi qua PR riêng, nêu lý do và phần code hoặc tài liệu phải đổi theo.
- Phiên bản: MAJOR khi bỏ hoặc đổi nghĩa một nguyên tắc, MINOR khi thêm, PATCH khi làm rõ câu chữ.
- Plan PHẢI có mục Constitution Check. Vi phạm PHẢI ghi vào Complexity Tracking kèm phương án đơn giản hơn đã loại.

**Version**: 1.0.0 | **Ratified**: 2026-12-22 | **Last Amended**: 2026-12-22
