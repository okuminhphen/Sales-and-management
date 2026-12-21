# Review code toàn dự án: 2026-12-17

Phạm vi: `apps/api`, `apps/web`, `apps/ai-service` trên nhánh `develop` (kể cả thay đổi chưa commit).
Review theo luồng nghiệp vụ: [business-review-2026-12-17](business-review-2026-12-17.md).
Kết quả gốc trước khi sửa: typecheck pass, API unit 553/553, Web 595/595.
Sau khi sửa: typecheck pass, API unit 558/558 (thêm 5 test).

## Đánh giá chung

Chia 3 app (Web / API / AI) trong một monorepo là **đúng**: deploy và scale độc lập, browser chỉ
gọi API, API làm BFF cho AI. Code backend chất lượng cao ở phần nhạy cảm (thanh toán, tồn kho,
phân quyền, logging). Kiến trúc backend: xem [backend.md](../architecture/backend.md#kết-luận-ngắn-có-phải-clean-architecture-không).

## Đã sửa trong lần review này

| # | Vấn đề | Mức | Sửa |
| --- | --- | --- | --- |
| 1 | 102 chỗ trong 53 service bắt lỗi DB/provider rồi trả `*_unavailable` **mà không log** (kể cả IPN VNPay, checkout). Sự cố production sẽ không có dấu vết | Cao | Thêm `observability/dependency-failure.ts`; mọi chỗ đó gọi `reportDependencyFailure(scope, error)` (log `application.dependency_failed`, đã che PII) |
| 2 | Module `address`: hardcode URL GHN **dev**, không timeout (request treo vô hạn), endpoint công khai không rate limit/cache (đốt quota GHN), `console.log` lỗi, code JS không kiểu | Cao | Viết lại theo ports & adapters: `AddressDirectoryService` (cache 12h, không cache lỗi) + adapter `GhnAddressDirectory` (timeout, đọc `GHN_BASE_URL`/`GHN_TOKEN`/`GHN_TIMEOUT_MS` qua env schema) + rate limit 60/phút/IP; giữ nguyên contract `EM/EC/DT` |
| 3 | `infrastructure/shipping/ghn.service.ts` và `utils/cacheHelper.ts` là code chết; file GHN còn `console.log(res.data)` (lộ địa chỉ/SĐT nếu được dùng) | Trung bình | Xóa |
| 4 | JWT verify không cố định thuật toán | Trung bình | Cố định `HS256` khi ký và verify |
| 5 | `JWT_SECRET` production chỉ cần ≥ 3 ký tự | Trung bình | Production bắt buộc ≥ 32 ký tự (+ test) |
| 6 | Chữ ký VNPay sắp key bằng `localeCompare` (phụ thuộc locale ICU của runtime) | Thấp | So sánh theo thứ tự byte |
| 7 | 18 module rỗng + `models/`, `migrations/`, `seeders/` rỗng còn sót từ legacy | Thấp | Xóa thư mục rỗng |
| 8 | README ghi "31 file `@ts-nocheck`" (thực tế 0) | Thấp | Cập nhật |

## Chưa sửa: cần quyết định hoặc PR riêng

| # | Vấn đề | Mức | Đề xuất |
| --- | --- | --- | --- |
| A | Use case checkout/xác nhận/hủy đơn nằm trong repository (SQL), application mỏng | Trung bình | Lộ trình Unit of Work + domain trong [backend.md](../architecture/backend.md#hướng-tiến-tới-clean-architecture-làm-dần-không-viết-lại) |
| B | Không có refresh token: khách bị đăng xuất sau 15 phút | Trung bình | Cần PO quyết định, xem PRD câu hỏi mở 4 |
| C | Hai định dạng response (`EM/EC/DT` và `error{}`) | Trung bình | Chuẩn hóa dần theo module, sửa parser web cùng PR |
| D | Endpoint RPC (`/product/create`) và `:userId` dư thừa trên URL của chính mình | Thấp | REST + `/me` ở API version sau |
| E | Frontend: trang lẫn giữa `components/` và `pages/`; Tailwind build sẵn 61 KB nhưng không cài Tailwind; chồng Bootstrap + FontAwesome + react-icons | Trung bình | Xem [frontend.md](../architecture/frontend.md) |
| F | AI: đọc chung DB bằng user API, không xác thực API→AI, fit TF-IDF mỗi request | Trung bình | Xem [ai-service.md](../architecture/ai-service.md) |
| G | Seed không cấp quyền cho 5 vai trò ngoài SUPER_ADMIN | Trung bình | Chốt ma trận trong [roles-and-permissions](../product/roles-and-permissions.md) |
| H | Xác nhận đơn yêu cầu đã trả đủ tiền, nên đơn nhận tại cửa hàng trả tiền mặt không xác nhận được | Trung bình | PO quyết định luồng tiền mặt tại quầy |
| I | `PAYMENT_WEBHOOK_SECRET` bắt buộc ở production nhưng không được dùng; `DEFAULT_FULFILLMENT_BRANCH_ID` (mặc định 13) không dùng | Thấp | Xóa khỏi env schema hoặc dùng |
| J | Tên file hậu tố `-v2` dù v1 đã xóa | Thấp | Đổi tên hàng loạt trong PR riêng |
| K | Advisory `cloudinary`/`multer-storage-cloudinary` | Cao trước production | Theo `tasks/followups.md` |

## Ghi chú

- Integration test (cần MySQL/Redis) chưa chạy lại trong lần này; CI sẽ chạy.
- Test web có một lần fail khi chạy song song với test API, lần chạy lại pass 595/595: theo dõi flaky.
