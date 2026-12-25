# Onboarding

Cập nhật: 2026-12-22. Mục tiêu: chạy được hệ thống, hiểu ranh giới chính và mở được PR đầu tiên.

## 1. Chạy hệ thống

- [ ] Làm theo [chạy local](local-development.md). Web mở được ở `http://localhost:3000`.
- [ ] `npm run db:migrate:status --workspace @sales/api` báo không còn migration chờ.
- [ ] Đăng nhập `/admin/login` bằng tài khoản bạn đặt trong `.env`.
- [ ] Đăng ký một khách, thêm hàng vào giỏ và đặt đơn nhận tại cửa hàng.

Gặp lỗi thì xem [sự cố thường gặp](../operations/runbook.md#sự-cố-thường-gặp).

## 2. Hiểu sản phẩm

- [ ] [Product brief](../product/brief.md) và [thuật ngữ](../product/glossary.md).
- [ ] [Vai trò và phân quyền](../product/roles-and-permissions.md).
- [ ] [Nền tảng nhiều shop](../platform/README.md): hướng đi và phần chưa làm.

## 3. Hiểu code

- [ ] [Kiến trúc tổng quan](../architecture/overview.md), rồi phần bạn làm: [backend](../architecture/backend.md), [frontend](../architecture/frontend.md) hoặc [AI service](../architecture/ai-service.md).
- [ ] Bốn [ADR](../adr/). Đọc kỹ ADR-0003 về tách shop.
- [ ] Lần theo một luồng từ đầu tới cuối: `POST /checkout/quotes` rồi `POST /orders` trong [spec checkout](../specs/cart-checkout.md) và `apps/api/src/modules/commerce/`.

Năm điều dễ sai nhất:

1. Mọi hàm repository trên dữ liệu shop nhận `StoreScope` đầu tiên. Dữ liệu shop khác trả như không tồn tại.
2. ID là chuỗi, tiền là chuỗi `DECIMAL`. Không đổi sang `number`.
3. Không sửa migration đã merge. Checksum sai thì API không khởi động.
4. Không gọi dịch vụ ngoài trong transaction. Ghi sự kiện vào outbox.
5. Integration test chỉ chạy trên database có hậu tố `_test`.

## 4. PR đầu tiên

- [ ] Đọc [quy trình đóng góp](contributing.md) và [constitution](../../.specify/memory/constitution.md).
- [ ] Chọn một mục nhỏ trong [việc còn lại](../../tasks/followups.md) hoặc sửa chỗ tài liệu này làm bạn vướng.
- [ ] Tính năng nhiều bước thì bắt đầu bằng [Spec Kit](spec-kit.md).
