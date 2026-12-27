# HappyShop

[![CI](https://github.com/okuminhphen/Sales-and-management/actions/workflows/ci.yml/badge.svg?branch=develop)](https://github.com/okuminhphen/Sales-and-management/actions/workflows/ci.yml)

Hệ thống bán hàng online và quản lý kho nhiều chi nhánh, đang được mở rộng thành nền tảng cho nhiều shop độc lập.
Khách đặt hàng trên web và nhận tại cửa hàng. Nhân viên xử lý đơn, tồn kho và điều chuyển. Chatbot trả lời dựa trên catalog thật.

> **Trạng thái:** chạy trên máy cá nhân và Docker, chưa phát hành production. Chưa mở bán cho shop thứ hai.
> Tiến độ nằm ở [checklist nền tảng](docs/platform/todo.md).

## Thành phần

| Thư mục | Công nghệ | Trách nhiệm |
| --- | --- | --- |
| `apps/web` | React 19, Vite, Redux Toolkit, TypeScript | Trang bán hàng và trang quản trị |
| `apps/api` | Express, Sequelize, Socket.IO, TypeScript | REST API, xác thực, nghiệp vụ, realtime và worker |
| `apps/ai-service` | FastAPI, SQLAlchemy async, scikit-learn, Gemini | Chat và gợi ý sản phẩm |
| `apps/landing` | HTML, CSS, JavaScript | Trang giới thiệu và demo Studio, chạy độc lập |
| `infra` | PostgreSQL 17, Redis 7.4, Qdrant, RabbitMQ | Hạ tầng local bằng Docker Compose |

```text
Trình duyệt
  └─ Web React/Nginx
      ├─ REST + Socket.IO ──> API Express ──> PostgreSQL
      │                              ├──────> Redis
      │                              └─ outbox ─> RabbitMQ ─> AI indexer ─> Qdrant
      └─ /api proxy ─────────> API ─────────> AI FastAPI ──> PostgreSQL/Gemini
```

Ba ứng dụng nằm chung repository nhưng build và deploy riêng. Backend chia module theo nghiệp vụ, mỗi module có
`application`, `interfaces/http` và `persistence`. Đọc thêm ở [kiến trúc tổng quan](docs/architecture/overview.md).

## Chạy local

Cần Node.js 22 trở lên, Python 3.12 trở lên, Docker và Git. Lệnh dưới dùng PowerShell.

```powershell
Copy-Item .env.example .env
npm ci
npm run infra:up

cd apps/ai-service
py -3.12 -m venv .venv
.venv\Scripts\python.exe -m pip install -e ".[dev]"
cd ../..

$env:V2_MIGRATIONS_ENABLED='true'
$env:V2_MIGRATIONS_TARGET_DATABASE='sale_and_managements_db'
npm run db:migrate --workspace @sales/api
npm run db:seed --workspace @sales/api
```

Trên Windows, mở `start-local.cmd` để chạy Web, API, AI, hai worker mặc định và worker trợ lý nếu đã bật. Dừng bằng `stop-local.cmd`.
Cách chạy từng phần, đổi cổng và bật index AI nằm ở [hướng dẫn chạy local](docs/process/local-development.md).

| Địa chỉ | Dịch vụ |
| --- | --- |
| `http://localhost:3000` | Web |
| `http://localhost:8080/health/live` | API |
| `http://localhost:8000/docs` | AI, tài liệu OpenAPI |

Tài khoản chủ shop được tạo riêng, xem [gán chủ cho `happyshop`](docs/database.md#gán-chủ-cho-happyshop).
Sau khi gán chủ, có thể chạy `npm run db:seed:demo --workspace @sales/api` trên máy cá nhân
để xem 12 sản phẩm mẫu có ảnh, giá và tồn tại hai điểm nhận hàng. Chạy lại giữ nguyên các món đã sửa.

## Kiểm tra

```powershell
npm run typecheck
npm test
npm run build
npm run docs:check
```

Phần Python chạy `ruff check .`, `mypy app` và `pytest` trong `apps/ai-service`. CI chạy các lệnh trên cùng integration test
với PostgreSQL và Redis thật. Chi tiết ở [chiến lược kiểm thử](docs/quality/testing-strategy.md).

## Tài liệu

| Bạn cần | Đọc |
| --- | --- |
| Mục lục toàn bộ tài liệu | [docs/README.md](docs/README.md) |
| Bắt đầu làm việc với dự án | [Onboarding](docs/process/onboarding.md) |
| Đóng góp code | [CONTRIBUTING.md](CONTRIBUTING.md) |
| Viết spec, plan và tasks | [Quy trình Spec Kit](docs/process/spec-kit.md) |
| Schema, migration và seed | [Database](docs/database.md) |
| Biến môi trường | [Cấu hình](docs/operations/configuration.md) |
| Triển khai và xử lý sự cố | [Triển khai](docs/operations/deployment.md), [runbook](docs/operations/runbook.md) |
| Thay đổi theo phiên bản | [CHANGELOG.md](CHANGELOG.md) |
| Báo lỗ hổng bảo mật | [SECURITY.md](SECURITY.md) |

## Giấy phép

Repository chưa khai báo giấy phép. Khi chưa có file `LICENSE`, người khác chưa được cấp quyền dùng lại hoặc phân phối mã nguồn.
