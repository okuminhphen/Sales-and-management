# Tài liệu HappyShop

Cập nhật: 2026-12-22. Đây là điểm vào duy nhất cho mọi tài liệu của dự án. Tài liệu sống
(phản ánh hệ thống hiện tại) nằm ở các thư mục chính; báo cáo có ngày đã hoàn thành nằm
trong `archive/`.

## HappyShop Platform đang phát triển

Xem [kết quả review](platform/review-2026-12-19.md) và [bản Studio nháp riêng tư](platform/studio-m1a.md) đã kiểm thử trên database tạm.

[HappyShop Platform](platform/README.md) đề xuất nhiều shop độc lập, ba giải pháp chuyên ngành, cửa hàng tổng hợp
và agent hỗ trợ dựng trang. Xem [landing độc lập](../apps/landing/index.html),
[Studio tương tác](../apps/landing/studio.html),
[PRD 2.0](platform/prd.md), [kiến trúc](platform/architecture.md),
[database đề xuất](platform/database.md) và [kế hoạch](platform/plan.md).
Các phần bên dưới tiếp tục mô tả hệ thống hiện tại.

## Thứ tự đọc cho người mới

Làm theo [onboarding](process/onboarding.md) để vừa chạy vừa đọc. Chỉ đọc thì theo thứ tự này:

1. [Product brief](product/brief.md): sản phẩm là gì, cho ai, vì sao.
2. [PRD](product/prd.md): phạm vi, tính năng, ưu tiên, yêu cầu phi chức năng.
3. [Vai trò và phân quyền](product/roles-and-permissions.md).
4. [Kiến trúc tổng quan](architecture/overview.md) rồi [Backend](architecture/backend.md).
5. [Spec tính năng](specs/README.md) của phần bạn sẽ làm.
6. [Quy trình đóng góp](process/contributing.md) trước khi mở pull request.

## Bản đồ tài liệu

| Thư mục | Nội dung | Người đọc chính |
| --- | --- | --- |
| [`product/`](product/) | Brief, PRD, vai trò/phân quyền, thuật ngữ | PO, BA, cả team |
| [`specs/`](specs/README.md) | Spec từng tính năng: user story, luật nghiệp vụ, trạng thái, API, tiêu chí chấp nhận | Dev, QA |
| [`architecture/`](architecture/) | Tổng quan hệ thống, backend, frontend, AI service | Dev, reviewer |
| [`api/`](api/) | Quy ước HTTP/realtime và danh mục endpoint | Dev FE/BE, QA |
| [`database.md`](database.md), [`database-v2/`](database-v2/README.md), [`sql/`](sql/) | Quy ước database, schema V2, manifest, script kiểm tra | Dev BE, vận hành |
| [`adr/`](adr/) | Quyết định kiến trúc và lý do, gồm [gia hạn phiên](adr/0008-session-renewal.md) | Tech lead, reviewer |
| [`design/`](design/) | Design system, checklist responsive, ghi chú migration UI | Dev FE, designer |
| [`ai/`](ai/) | Contract và nhật ký kỹ thuật của chatbot agent | Dev AI |
| [`operations/`](operations/) | [Cấu hình](operations/configuration.md), [triển khai](operations/deployment.md), [runbook](operations/runbook.md), [xử lý sự cố](operations/incident-response.md) | DevOps, on-call |
| [`quality/`](quality/) | Chiến lược kiểm thử, bảo mật, [dữ liệu cá nhân](quality/data-privacy.md), báo cáo review code | Dev, QA |
| [`process/`](process/) | [Onboarding](process/onboarding.md), [chạy local](process/local-development.md), [đóng góp](process/contributing.md), [Spec Kit](process/spec-kit.md), [release](process/release.md) | Cả team |
| [`../specs/`](../specs/) | Spec, plan và tasks của từng lần thay đổi | Dev, reviewer |
| [`../.specify/memory/constitution.md`](../.specify/memory/constitution.md) | Nguyên tắc bắt buộc | Cả team |
| [`archive/`](archive/) | Báo cáo audit/validation có ngày, chỉ để tra cứu lịch sử | Khi cần truy vết |

> `docs/database-v2/` giữ nguyên đường dẫn vì runtime API, migration runner và
> `scripts/database-v2` đọc manifest/DBML tại đây. Không di chuyển thư mục này.

## Bộ tài liệu chuẩn của một dự án và trạng thái

| Tài liệu | Mục đích | Trạng thái |
| --- | --- | --- |
| Product brief | Vấn đề, người dùng, mục tiêu, chỉ số thành công | Có |
| PRD | Phạm vi, danh mục tính năng, ưu tiên, NFR, câu hỏi mở | Có |
| Spec tính năng | Hành vi chi tiết, đủ để code và test | Có (10 spec) |
| Vai trò/phân quyền | Ai được làm gì, theo phạm vi nào | Có |
| Thuật ngữ | Thống nhất từ vựng nghiệp vụ | Có |
| Kiến trúc + ADR | Cấu trúc hệ thống và quyết định đã chốt | Có |
| API reference | Quy ước + endpoint | Có (thủ công); nên sinh OpenAPI cho API Node |
| Data model | Schema, ràng buộc, migration | Có |
| Design system | Token, component, accessibility | Có |
| Test strategy | Loại test, phạm vi, cổng CI | Có |
| Security | Mô hình đe dọa, kiểm soát, checklist release | Có |
| Deployment + runbook | Triển khai, rollback, xử lý sự cố | Có |
| Contributing/DoD | Quy trình làm việc của team | Có |
| Constitution + Spec Kit | Nguyên tắc và cách đi từ spec tới code | Có |
| Onboarding | Người mới chạy được và mở PR đầu tiên | Có |
| Xử lý sự cố | Phân mức, vai trò, mẫu postmortem | Có quy trình; chưa có lịch trực và kênh liên lạc |
| Dữ liệu cá nhân | Lưu gì, gửi cho ai | Có kiểm kê; chưa có thời hạn lưu và cách xóa |
| Release + Changelog | Cách phát hành và lịch sử thay đổi | Có; chưa có tag `v*` nào |
| Giấy phép | Ai được dùng mã nguồn | Chưa có: chủ repository quyết định |

## Quy ước viết tài liệu

- Tiếng Việt, tên kỹ thuật giữ nguyên tiếng Anh (`order`, `checkout`, `outbox`).
- Mỗi tài liệu sống ghi ngày cập nhật ở đầu. Khi code đổi hành vi, sửa spec trong cùng PR.
- Spec mới copy từ [mẫu spec](specs/README.md#mẫu-spec). Quyết định kiến trúc mới viết ADR
  đánh số tiếp theo trong `adr/`.
- Chạy `npm run docs:check` để tìm liên kết hỏng. CI chạy cùng lệnh này.
- Báo cáo audit/validation có ngày đặt vào `archive/<chủ-đề>/` sau khi xong việc; không
  để lẫn với tài liệu sống.
