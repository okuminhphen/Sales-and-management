# Task List: HappyShop UI/UX Refresh

> Trạng thái: UI Foundation đã hoàn thành. CL/CC/AS/AO/QG đã được người dùng phê
> duyệt ngày 2026-09-30 và hoàn thành ngày 2026-10-01.

## Phase A — Style and dependency foundation

- [x] **UF01 — Semantic tokens và global style entrypoint**
  - Acceptance:
    - Có token cho color, typography, spacing, radius, elevation, z-index, motion và breakpoint theo spec.
    - Global rules gồm focus-visible, media defaults và reduced-motion; Bootstrap bridge có phạm vi giới hạn.
    - Bootstrap được load trước foundation và không xóa `index.css` legacy.
  - Verify:
    - `npm run typecheck --workspace @sales/web`
    - `npm run build --workspace @sales/web`
    - Focused compatibility test cho import/render baseline.
  - Files dự kiến: `src/styles/_tokens.scss`, `_globals.scss`, `_bootstrap-bridge.scss`, `index.scss`, `src/App.tsx` hoặc `src/index.tsx`.
  - Dependencies: None.

- [x] **UF02 — Radix dependency boundary**
  - Acceptance:
    - `@radix-ui/react-tooltip` được cài ở Web workspace và khóa bằng lockfile;
      không dùng meta-package kéo các primitive ngoài phạm vi.
    - Dependency audit không có critical/high finding mới; không import Radix ngoài `components/ui`.
    - Có test/import guard tối thiểu cho boundary đã duyệt.
  - Verify:
    - `npm audit --workspace @sales/web --omit=dev`
    - `npm run typecheck --workspace @sales/web`
  - Files dự kiến: `apps/web/package.json`, `package-lock.json`, một boundary test.
  - Dependencies: None.

### Checkpoint A

- [x] Focused UI tests, Web typecheck và production build đạt.
- [x] Legacy Bootstrap control coexist với foundation mà không có console error mới.

## Phase B — Native primitives

- [x] **UF03 — Button primitive**
  - Acceptance:
    - Hỗ trợ `primary|secondary|ghost|danger`, size, loading và disabled.
    - Dùng native button semantics, default `type="button"`, token-only styling và focus-visible.
    - Loading không làm mất accessible name và chặn duplicate activation.
  - Verify: focused `button.test.tsx`, Web typecheck.
  - Files dự kiến: `components/ui/Button/*`, `components/ui/index.ts`, `tests/unit/ui/button.test.tsx`.
  - Dependencies: UF01.

- [x] **UF04 — IconButton primitive**
  - Acceptance:
    - Bắt buộc `label`, hỗ trợ ba size và touch target theo spec.
    - Render native button, có accessible name và không dùng empty `src`/decorative text.
    - Styling tái sử dụng button tokens nhưng không phụ thuộc implementation private của Button.
  - Verify: focused `iconButton.test.tsx`, Web typecheck.
  - Files dự kiến: `components/ui/IconButton/*`, `components/ui/index.ts`, test tương ứng.
  - Dependencies: UF01, UF03.

- [x] **UF05 — Surface primitive**
  - Acceptance:
    - Hỗ trợ semantic element hợp lệ và ba elevation `none|raised|overlay`.
    - Không dùng glass/blur mặc định; radius/border/shadow chỉ lấy từ token.
    - Props không cho phép tạo heading hierarchy sai ngầm định.
  - Verify: focused `surface.test.tsx`, Web typecheck.
  - Files dự kiến: `components/ui/Surface/*`, `components/ui/index.ts`, test tương ứng.
  - Dependencies: UF01.

- [x] **UF06 — StatusBadge primitive**
  - Acceptance:
    - Hỗ trợ semantic status đã duyệt với text bắt buộc và optional decorative icon.
    - Trạng thái vẫn phân biệt được khi không nhìn màu.
    - Không nhận raw domain enum trực tiếp; consumer phải map sang UI status.
  - Verify: focused `statusBadge.test.tsx`, Web typecheck.
  - Files dự kiến: `components/ui/StatusBadge/*`, `components/ui/index.ts`, test tương ứng.
  - Dependencies: UF01, UF05.

- [x] **UF07 — FeedbackState primitive**
  - Acceptance:
    - Có `loading|empty|error`, heading/message/action tùy loại.
    - Loading dùng status semantics phù hợp; error được announce nhưng không gây lặp liên tục.
    - Không fetch/retry trực tiếp; action được truyền từ consumer.
  - Verify: focused `feedbackState.test.tsx`, Web typecheck.
  - Files dự kiến: `components/ui/FeedbackState/*`, `components/ui/index.ts`, test tương ứng.
  - Dependencies: UF01, UF03, UF05.

### Checkpoint B

- [x] Toàn bộ native primitive tests đạt.
- [x] Search xác nhận primitives không import Redux/router/Axios/service.
- [x] Web typecheck và build đạt.

## Phase C — Complex interaction adapter

- [x] **UF08 — Tooltip wrapper dùng Radix**
  - Acceptance:
    - HappyShop wrapper là public API duy nhất; consumer không thấy Radix parts/type.
    - Tooltip mở bằng hover/focus, đóng bằng Escape và content có accessible relationship.
    - Motion dùng token và tắt khi `prefers-reduced-motion`.
  - Verify: focused `tooltip.test.tsx`, import-boundary search, Web typecheck/build.
  - Files dự kiến: `components/ui/Tooltip/*`, `components/ui/index.ts`, `tests/unit/ui/tooltip.test.tsx`.
  - Dependencies: UF01, UF02.

### Checkpoint C

- [x] Focused UI suite, typecheck và build đạt.
- [x] Không có direct `@radix-ui/*` import ngoài Tooltip adapter/test cho phép.

## Phase D — Documentation and closure

- [x] **UF09 — Design-system documentation và compatibility harness**
  - Acceptance:
    - Tài liệu mô tả token, primitive API, accessibility và migration examples.
    - Compatibility test render ít nhất một React Bootstrap control cạnh HappyShop primitives.
    - Không tạo production route/showcase hoặc kéo business logic vào foundation.
  - Verify: compatibility test, doc link/path check, Web typecheck.
  - Files dự kiến: `docs/ui/design-system.md`, compatibility test và tối đa ba file hỗ trợ.
  - Dependencies: UF03–UF08.

- [x] **UF10 — Final UI foundation quality gate**
  - Acceptance:
    - Full Web tests, typecheck, build và `git diff --check` đều đạt.
    - Manual checklist ghi nhận keyboard, zoom 200%, reduced motion và viewport 320/375/768/1024/1440.
    - Review xác nhận không đổi API/Redux/auth/database và không lẫn dirty changes ngoài phạm vi.
  - Verify:
    - `npm run test --workspace @sales/web`
    - `npm run typecheck --workspace @sales/web`
    - `npm run build --workspace @sales/web`
    - `git diff --check`
  - Files dự kiến: validation evidence trong `docs/ui/` nếu cần; không mở rộng source scope.
  - Dependencies: UF09.

### Final checkpoint

- [x] Spec success criteria 1–7 đều có evidence tại `docs/ui/ui-foundation-validation.md`.
- [x] Codex review hoàn tất; không có blocker trước khi bắt đầu `customer-landing`.

## Approval checkpoint — Downstream UI

- [x] Người dùng phê duyệt spec/plan `customer-landing`, `customer-commerce`,
  `admin-shell-dashboard`, `admin-operations` và `ui-quality-gate`.
  - Acceptance: hướng thiết kế, phạm vi, build order và boundaries được chấp thuận.
  - Verify: đổi trạng thái năm spec/plan sang `Đã phê duyệt` trước khi code.
  - Files: `.phunglm/specs/*.md`, `.phunglm/plans/*.md` liên quan.

## Customer branch

- [x] **CL01–CL03 — Storefront shell, navigation và content pages**
  - Acceptance: shell semantic, navigation responsive/keyboard, footer, About,
    Contact và Not Found hoàn chỉnh.
  - Verify: focused tests, typecheck, manual 320/1440px.
  - Files: chi tiết tại `.phunglm/plans/customer-landing.md`.
- [x] **CL04–CL07 — ProductCard, landing sections, hero và route checkpoint**
  - Acceptance: Home editorial đầy đủ state; banner/image fallback an toàn; routes
    dùng page mới và không còn warning/`@ts-nocheck` trong phần đã migrate.
  - Verify: focused/full tests, typecheck, build, diff check.
  - Files: chi tiết tại `.phunglm/plans/customer-landing.md`.
- [x] **CC01–CC04 — Form contract, listing, detail và cart**
  - Acceptance: controlled input ổn định; browse → detail → cart responsive và
    giữ V2/store contracts.
  - Verify: commerce + cart/catalog contract tests, typecheck.
  - Files: chi tiết tại `.phunglm/plans/customer-commerce.md`.
- [x] **CC05–CC08 — Auth, account/orders, payment và lazy routes**
  - Acceptance: purchase flow hoàn chỉnh, không React form warning, protected
    routes giữ behavior và customer chunks được tách.
  - Verify: auth/order/payment tests, full tests, typecheck, build.
  - Files: chi tiết tại `.phunglm/plans/customer-commerce.md`.

## Admin branch

- [x] **AS01–AS03 — Typed navigation, responsive shell và admin login**
  - Acceptance: role nav đúng, mobile drawer/desktop collapse accessible, auth
    behavior không đổi.
  - Verify: admin shell/login tests, typecheck, manual viewport matrix.
  - Files: chi tiết tại `.phunglm/plans/admin-shell-dashboard.md`.
- [x] **AS04–AS07 — KPI, charts, recent orders và lazy admin tabs**
  - Acceptance: dashboard typed đầy đủ state, money/status đúng và operation tabs
    không bị eager-load.
  - Verify: admin/V2 tests, full tests, typecheck, build/bundle review.
  - Files: chi tiết tại `.phunglm/plans/admin-shell-dashboard.md`.
- [x] **AO01–AO02 — Shared admin operation composites**
  - Acceptance: header, toolbar, table, form field và confirm dialog có semantics,
    keyboard và responsive tests.
  - Verify: admin-operation component tests, typecheck.
  - Files: chi tiết tại `.phunglm/plans/admin-operations.md`.
- [x] **AO03–AO05 — Catalog, branch/inventory và order screens**
  - Acceptance: screen dùng shared patterns; mutation payload giữ contract; branch
    update 400 hiển thị actionable error và không gửi null sai contract.
  - Verify: screen + V2/service tests, typecheck after each family.
  - Files: chi tiết tại `.phunglm/plans/admin-operations.md`.
- [x] **AO06–AO08 — Stock/transfer, compatibility và operations checkpoint**
  - Acceptance: fulfillment flows/permissions giữ nguyên; migrated screens không
    còn `@ts-nocheck`; cleanup có consumer proof.
  - Verify: focused/full tests, typecheck, build, diff check.
  - Files: chi tiết tại `.phunglm/plans/admin-operations.md`.

## Final UI quality gate

- [x] **QG01–QG03 — Contract, console, accessibility và responsive matrix**
  - Acceptance: không form/image/async warning; route×viewport×state checklist đạt;
    keyboard/zoom/reduced motion có evidence.
  - Verify: focused/full tests và manual validation records.
  - Files: chi tiết tại `.phunglm/plans/ui-quality-gate.md`.
- [x] **QG04–QG05 — Bundle, cleanup và final reviews**
  - Acceptance: route/tab splitting được chứng minh; no P0/P1; năm review docs và
    limitation/follow-up đầy đủ.
  - Verify: full tests, typecheck, build, diff check, final Git status review.
  - Files: chi tiết tại `.phunglm/plans/ui-quality-gate.md`.

## Database runtime hardening — 2026-10-15

- [x] Thống nhất session UTC cho API, worker và DB utilities; test epoch/ISO và
  voucher window trên MySQL `_test`, không backfill timestamp cũ.
- [x] Startup xác minh đúng migration inventory/checksum và tập bảng V2.
- [x] Sửa port host local 4306 và thêm DB preflight chỉ đọc trước launcher.
- [x] Web hỗ trợ đủ 5 trạng thái stock request; test cancel → reload/fulfilled.
- [x] Kiểm chứng 104 FK và 65 CHECK, API transaction/concurrency suites,
  typecheck/build API/Web và full Web 175/175 (một fork worker, exit 0).
- [x] Review và evidence: `docs/database-v2/runtime-hardening-validation.md`.
  Docker Engine tắt ở checkpoint hardening này; đã bật và kiểm chứng lại ở
  backend readiness bên dưới. Không reset DB, không commit/push.

## Backend DB readiness — duyệt 2026-10-15, kiểm chứng 2026-10-16

Evidence: `docs/database-v2/backend-audit-2026-10-15.md`; chi tiết acceptance,
files, verification và dependencies tại phần cùng tên trong `tasks/plan.md`.

- [x] Người dùng duyệt gỡ POS, BR01–BR07 và policy paid active hold.
- [x] BR00: gỡ implementation POS và Web client/thunk/types; route cũ trả 404.
- [x] BR01: JSON snapshot regression + fix cho online checkout.
- [x] BR02: paid pickup sau deadline vẫn xử lý được, giữ unpaid/unknown guards.
- [x] BR03: parser malformed/oversized request trả đúng 400/413.
- [x] Checkpoint A: regression + typecheck/build đạt, không schema/data workaround.
- [x] BR04: worker env/connection/logger không phụ thuộc HTTP-only config.
- [x] BR05: command/flag outbox local/production và isolated publish wiring.
- [x] BR06a: expiry worker có Compose service và guarded unpaid-release test.
- [x] BR06b: launcher quản lý worker theo PID/start-time; 16 test đạt;
  chưa chạy full launcher với DB chính (xem limitation).
- [x] BR07: API 645/645, Web 175/175, build/typecheck, worker/HTTP/DB audit đạt;
  evidence: `docs/database-v2/backend-readiness-validation.md`.
- [ ] BR08: chốt spec/approval riêng cho pickup handover và payment reconciliation;
  chưa triển khai delivery/returns/refunds chỉ từ plan sửa lỗi này.

## Frontend API audit — 2026-10-16

- [x] Push backend checkpoint `6645a1c` lên origin/develop, xác nhận SHA remote.
- [x] Đối chiếu API/service/route customer và admin; browser login/product/admin/
  payment-result và 12 scenario tích hợp thực với DB cách ly.
- [x] Ghi findings, capability matrix, giới hạn và cleanup tại
  `docs/ui/frontend-api-audit-2026-10-16.md`; DB chính không thay đổi.
- [x] FR01–FR04: session isolation, partial edit, own-order policy và payment facts.
- [x] FR06–FR08: transfer UI, recovery/cart/chat và các đường vào capability hiện có.
- [ ] FR05: truncation/N+1 đã sửa; full server filtering/paging UI còn lại.
- [ ] FR09: local/API/browser critical paths đạt; sandbox/provider và full device/
  accessibility matrix chưa đủ. Evidence: `docs/ui/frontend-readiness-validation-2026-10-17.md`.

## AI agent tư vấn mua sắm — LangChain/LangGraph/MCP — 2026-10-20

Chi tiết kiến trúc: mục “AI agent tư vấn mua sắm” trong [plan.md](plan.md).
AG00 đã kiểm chứng offline trên Windows; AG01 contracts hoàn tất ngày 2026-10-24.
AG02 trở đi là công việc tương lai, chỉ mở khi người dùng yêu cầu.
Không thay trạng thái BR08/FR05/FR09 hoặc các công việc phía trên.

- [x] Ghi kế hoạch theo mục tiêu agent: LangGraph + LangChain + MCP + RAG,
  guardrails/citations, hybrid search, memory, token/cost governance và lộ trình học.
- [x] Chốt cách học: làm task người dùng chỉ định, kiểm tra, giải thích, dừng để
  người dùng đọc và chỉ chuyển phần tiếp khi người dùng yêu cầu.
- [x] Người dùng yêu cầu bắt đầu AG00 ngày 2026-10-20; chỉ làm AG00 rồi giải thích
  và dừng trước AG01. Kết quả: verified offline.
- [x] Người dùng yêu cầu AG01 ngày 2026-10-24; hoàn tất contracts và validation,
  kiểm thử, ghi hướng dẫn học; dừng trước AG02 để người dùng đọc.

### Quy tắc thực hiện từng phần để học

1. Người dùng chỉ định mã task, ví dụ “làm AG00”. Kiểm tra dependencies; nếu chưa
   đủ thì nêu dependency còn thiếu, không tự mở cả chuỗi task.
2. Làm trọn phần đã chọn, kiểm tra phù hợp, sửa lỗi trong phạm vi và cập nhật các
   checkbox acceptance theo evidence. Task quá rộng thì tách lát nhỏ, mỗi lát là
   một phần học; không âm thầm gộp nhiều task liên tiếp.
3. Giải thích kết quả theo mẫu dưới đây, có link file/hàm thực tế và ví dụ. Ghi
   tóm tắt vào `docs/ai/learning-log.md` theo task khi đã làm; chưa tạo evidence giả.
4. Dừng sau phần đó. Người dùng hỏi thêm thì tiếp tục giải thích phần hiện tại;
   “đã hiểu/ok” đơn thuần không tự động là lệnh triển khai phần sau.
5. Chỉ bắt đầu task kế khi người dùng yêu cầu, ví dụ “làm tiếp AG01”. Yêu cầu đổi
   cách làm trong tương lai của người dùng được ưu tiên.

Mẫu giải thích sau mỗi task:

- Mục tiêu: task giải quyết vấn đề gì trong chatbot.
- Luồng: input -> các bước -> output, kèm một ví dụ chạy cụ thể.
- Đọc code: file/hàm theo thứ tự và vai trò của chúng.
- Lựa chọn: vì sao dùng công nghệ/cách này, tradeoff và phương án khác.
- Tự kiểm tra: lệnh chạy, kết quả mong đợi, lỗi phổ biến và evidence đã có.
- Vận dụng: cách mang phần này sang một bài toán khác; một câu hỏi/bài thử tùy chọn.

Theo dõi riêng trạng thái kỹ thuật (pending/in_progress/verified hoặc blocked) và
trạng thái học (chưa giải thích/đã giải thích/chờ người dùng yêu cầu tiếp) trong
learning log. Không tự đánh dấu người dùng đã hiểu. Bài thử không là điều kiện
bắt buộc để tiếp tục nếu người dùng chọn bỏ qua.

### Điều kiện bắt đầu và bàn giao từng task

- Trước khi làm: xác nhận task được chỉ định, đọc dependencies/evidence hiện có,
  chốt output và verification trong phạm vi; không tự làm task phụ thuộc còn thiếu.
- Khi hoàn thành: acceptance có evidence, kiểm tra cần thiết đạt, contract hiện có
  vẫn đúng và phần giải thích đủ để tự đọc/chạy. Tick từng acceptance đã đạt;
  không tick phần provider/infra chưa kiểm chứng chỉ vì fake/unit tests đạt.
- Nếu bị chặn: ghi rõ nguyên nhân, phần đã kiểm chứng và thông tin cần để tiếp tục.
  Giữ task chưa hoàn tất, không tự đổi backend/package/model để né blocker mà chưa
  đối chiếu mục tiêu và contract. Các sửa lỗi trong phạm vi task được làm đến nơi.
- Bàn giao gồm file thay đổi, lệnh/kết quả thực, demo/example, giới hạn còn lại và
  task kế được đề xuất; kết thúc turn để người dùng đọc, không tự bắt đầu task kế.
- `docs/ai/learning-log.md` sẽ được tạo khi có phần thực hiện đầu tiên. Mỗi entry
  có mã task, trạng thái kỹ thuật, trạng thái giải thích, kiến thức học được,
  file/hàm cần đọc, evidence và phần chưa kiểm chứng. Không điền ngày hoàn thành/
  kết quả hoặc xác nhận đã hiểu khi chưa thực sự xảy ra.

Trình tự ba buổi đầu: AG00 -> AG01 -> AG02. Từng task là một phần riêng;
trình tự này chỉ hướng dẫn chọn phần tiếp, không cho phép tự chạy cả ba.

Quy ước verification: Python chạy trong apps/ai-service, Node chạy repo root.
Mỗi task chạy focused tests tương ứng; thay đổi Python thêm ruff/mypy, TypeScript
thêm typecheck workspace. Lệnh/tên test mới là mục tiêu cần tạo, không khẳng định
đã tồn tại. Chưa gọi provider thật trong CI mặc định. Mỗi task 2–5 file; vượt scope
phải tách tiếp. Mỗi milestone ghi bài học, failure modes và quyết định tái sử dụng.

### Milestone A — Nền tảng và policy agent xuyên suốt

#### AG00 — Kiểm chứng compatibility stack

- [x] Pin matrix Python/LangChain/LangGraph/Gemini/MCP/Qdrant; xác định một client
  adapter MCP và SDK/protocol tương thích, kiểm tra model tool/JSON capabilities.
- [x] Clean install reproducible theo pip/constraints hiện có; review dependency
  graph, license/advisory và incompatibility google-genai; chưa đổi shared infra.
- [x] Bàn giao matrix “đang có/đề xuất/đã kiểm chứng”, import/structured-output/
  tool-schema smoke offline, lệnh tái tạo và dependency chưa chốt. Chưa làm graph
  thật, PDF ingestion, MCP business server hoặc gọi provider để chứng minh task này.
- Dependencies: None. Scope M.
- Files dự kiến: AI pyproject.toml, constraints/lock Python, compatibility note,
  tests/test_agent_dependencies.py, API package.json (lockfile root đi kèm nếu cần;
  tách commit package Node sang AG08 nếu vượt 5 file).
- Verify: dependency smoke/import, fake model structured/tool call; optional provider
  smoke opt-in có cap; ghi rõ model access chưa kiểm chứng nếu không có credentials.
- Học sau task: phân biệt framework/runtime/provider/protocol/vector store; biết
  đọc matrix/lock và lý do chọn version. Optional provider smoke là evidence riêng,
  không bắt buộc để kết luận compatibility offline đã đạt.
- Evidence: [báo cáo AG00](../docs/ai/ag00-compatibility.md),
  [learning log](../docs/ai/learning-log.md). Clean wheel/hash install 138 packages;
  6 probes offline đạt; full AI suite 18 passed/2 MySQL integration skipped;
  Ruff/mypy/pip check đạt; audit lock cuối không báo known vulnerability.
  TS server, live provider, Linux và shared infra chưa kiểm chứng; không coi các
  phần đó là hoàn thành. Dừng trước AG01 để người dùng đọc/yêu cầu tiếp.

#### AG01 — Contracts agent, evidence và tools

Đã được người dùng yêu cầu triển khai ngày 2026-10-24. Thực hiện AG01a (Python,
shared fixtures, test) rồi AG01b (Zod, Web types, contract/HTTP regression tests);
mỗi lát khoảng 3–5 file. Cả hai thuộc AG01, chưa mở AG02 hoặc nối graph vào runtime.

- [x] Chốt DTO request/response/state/evidence/tool schemas: enum status, IDs, money,
  citation pages/version, message max 2.000; giữ reply/products compatibility;
  tách state CAS/schema/graph version, terminal/error/cancellation statuses.
- [x] Có schema fixtures cho valid/invalid/mixed-intent/partial/unknown; BFF strict
  response và source ID mapping không nhận arbitrary URL/path.
- Dependencies: AG00. Scope M.
- Files: AI api/chat_dto.py và application/contracts/*.py (sau AG01-R),
  API chatbot.dto.ts, Web types/chatbot.ts, shared contract fixture,
  tests/contract_registry.py và tests/test_agent_contracts.py.
- Verify: Pydantic fixture test + API/Web typecheck; ghi rõ rollout order strict DTO.
- Học sau task: tự đọc một request/response/tool schema và chỉ ra field nào do
  model được đề xuất, field nào phải do server quyết định; chưa nối graph phục vụ.
- Evidence: [AG01 contracts](../docs/ai/ag01-contracts.md),
  [learning log](../docs/ai/learning-log.md). Python 109 passed/2 MySQL skipped;
  API 99 passed; Web 19 passed; API/Web typecheck, Ruff/mypy đạt. Bảng transition
  graph, enforcement và registry facts thực tế thuộc AG02/AG07; mới có tool args,
  chưa triển khai MCP server hoặc đổi runtime sang agent.

#### AG01-R — Sắp xếp AI service theo trách nhiệm

Người dùng chốt cấu trúc và yêu cầu thực hiện ngày 2026-10-25. Refactor riêng
AG01-R, giữ nguyên hành vi/JSON contract; không bắt đầu AG02.

- [x] Chuyển DTO HTTP sang api/chat_dto.py, contract nội bộ vào
  application/contracts/{validation,chat_result,intent,answer,evidence,state,tool_inputs}.py.
- [x] Domain giữ model nghiệp vụ; chuyển PublicProduct/ChatReply sang contract kết quả,
  Product.to_public_dict sang application/product_mapper.py; cập nhật mọi caller.
- [x] Tách middleware sang api/request_logging.py; main.py giữ wiring/lifecycle.
  Registry fixtures chuyển vào tests/contract_registry.py.
- [x] Giữ schema/OpenAPI và test hành vi; kiểm chiều import, Ruff/mypy, Python suite.
- [x] Cập nhật tài liệu, đường dẫn đọc và giải thích từng nhóm file; dừng trước AG02.
- Evidence: [README AI service](../apps/ai-service/README.md),
  [learning log](../docs/ai/learning-log.md). 17 JSON Schema và toàn bộ OpenAPI
  khớp mốc trước refactor; Python 115 passed/2 MySQL skipped, Ruff đạt,
  mypy đạt trên 33 source files. Chưa chạy provider/database thật.

#### AG02 — LangGraph skeleton với guards và budget từ đầu

- [ ] Có StateGraph/conditional edges với model fake: intent -> bounded tool gate/
  observations -> draft -> validation -> END/clarify; runtime context tách secrets,
  bảng transition/invariant và version typed cụ thể.
- [ ] Giới hạn node/model/tool/token/deadline và một repair; input/role validation,
  output typed, no secret logs, abort/deadline không schedule bước mới và fail-safe
  khi tool/model lỗi; cancel/complete race không trả kết quả muộn sang run khác.
- Dependencies: AG01. Scope M.
- Files: agent/state.py, agent/graph.py, agent/guards.py, agent/budget.py,
  tests/test_agent_graph.py.
- Verify: fake trajectories, loop/parallel-budget/invalid tool/oversize/error cases;
  graph state/edge snapshot có kiểm chứng, không dùng hidden reasoning.
- Học sau task: tự theo một input qua các node/edges và giải thích vì sao graph
  dừng, hỏi lại hoặc reject tool; có ví dụ success và failure chạy offline.

#### AG03 — Snapshot PDF và manifest nguồn

- [ ] Hai PDF copy nguyên bản vào demo/sources có version/hash; manifest PDF
  allowlist thay nguồn index Markdown trùng và giữ demo/provenance.
- [ ] Có source registry kiểm path/symlink/root/status/size/signature, JSON size
  gắn source version/hash; production reject demo.
- Dependencies: AG01. Scope M.
- Files: hai PDF snapshot, demo/manifest.json, knowledge/source_registry.py,
  tests/test_source_registry.py.
- Verify: hashes, path traversal/symlink/invalid PDF/unknown dataset, nguồn đủ
  và không tự cho bảng size demo áp toàn catalog.

#### AG04 — Parse, chunk và preview có provenance

- [ ] Text đúng tiếng Việt/units, bỏ footer, nối section qua trang và giữ table;
  tạo LangChain Documents giữ pages/section/parent/conditions.
- [ ] Preview chunks offline, token limit đo thật, PDF/JSON size rows khớp;
  lỗi parser/mất bảng/text rỗng chặn publish.
- Dependencies: AG00, AG03. Scope M.
- Files: infrastructure/pdf_loader.py, knowledge/chunking.py,
  scripts/preview_knowledge.py, tests/test_pdf_ingestion.py, fixtures/chunk_preview.json.
- Verify: focused parse/split tests trên đúng hai PDF, đọc preview và kiểm nguồn
  trang/conditions trước khi embedding.

#### AG05 — Index Qdrant knowledge theo snapshot

- [ ] Embeddings bridge giữ model/dimension/task types; upsert IDs ổn định,
  hash dedup, staging snapshot và atomic alias publish/rollback.
- [ ] Collection demo tách catalog; single writer lock, failed ingest giữ active
  nguyên vẹn; filter payload và model mismatch có test.
- Dependencies: AG04. Scope M.
- Files: infrastructure/langchain_embeddings.py, infrastructure/qdrant_knowledge.py,
  scripts/ingest_knowledge.py, knowledge/index_manifest.py,
  tests/test_knowledge_index.py.
- Verify: fake embeddings offline + Qdrant integration namespace test; re-ingest
  unchanged không gọi embedding, failed publish và alias rollback đạt.

#### AG06 — Dense semantic retrieval baseline

- [ ] Query embedding -> scoped retriever -> context sections; filter server
  snapshot/topic/status, pin một snapshot trong run, expand related conditions.
- [ ] Có no_evidence vs dependency_error; dense/whole-document baseline trên
  câu seed, không dùng score như confidence xác suất.
- Dependencies: AG05, AG02. Scope M.
- Files: knowledge/retrieval.py, infrastructure/langchain_retriever.py,
  knowledge/evidence_selection.py, tests/test_knowledge_retrieval.py.
- Verify: source recall, exception inclusion, filter đúng LangChain payload path,
  injected client dataset và source sai version bị loại.

#### AG07 — Citation và groundedness/facts validation

- [ ] Claim/source IDs phải thuộc evidence run; server dựng document/version/
  section/pages, kiểm facts ngày/phí/range/giá và unknown có căn cứ.
- [ ] Test nguồn có thật nhưng không hỗ trợ claim; repair bounded hoặc abstain,
  URL/path model bịa không được dựng thành citation.
- Dependencies: AG01, AG06. Scope M.
- Files: agent/evidence_registry.py, agent/answer_validation.py,
  knowledge/policy_facts.py, tests/test_citation_grounding.py,
  fixtures/policy_facts.json.
- Verify: citation correctness/coverage fixtures, wrong pages/version/claim,
  thiếu ngoại lệ, không nhầm entailment judge với chứng minh deterministic.

#### AG08 — Commerce MCP server đọc V2

- [ ] SDK entrypoint/process riêng expose catalog/product/variants/availability
  typed, reuse application services; caps/validation/outputSchema/structuredContent.
- [ ] Test chỉ có tools đọc, annotation không thay enforcement; DB credentials
  tối thiểu, không expose SQL/URL/shell/private account.
- Dependencies: AG00, AG01. Scope M.
- Files: API mcp/server.ts, mcp/catalog-tools.ts, worker/run-commerce-mcp.ts,
  tests/integration/commerceMcp.test.ts, npm scripts/lock change như một dependency slice.
- Verify: real protocol list/call valid/invalid/oversize/unknown tool, canonical
  money/stock semantics; nếu vượt 5 file tách dependency entrypoint trước tools.

#### AG09 — MCP client adapter và tool policy

- [ ] Pinned endpoint/schema fingerprint -> LangChain tools; args validated,
  trusted principal/context ngoài prompt, unknown tool/schema drift bị chặn.
- [ ] Stdio lifecycle local, timeout/cancel/error mapping và kết quả bounded;
  model output không quyết command/env/URL; abort signal truyền qua adapter,
  upstream chưa chắc dừng thì giữ usage unknown, không coi là miễn phí.
- Dependencies: AG02, AG08. Scope M.
- Files: infrastructure/mcp_client.py, agent/tool_registry.py, agent/tool_policy.py,
  tests/test_mcp_client.py, tests/test_tool_policy.py.
- Verify: client-server integration thật, malicious description/result, spoofed
  actor, repeated call budget, shutdown không rò process/connection.

#### AG10 — Policy agent graph có tool loop

- [ ] LangChain intent/slots + bind_tools chọn search_knowledge; LangGraph
  observation -> retrieve lại hoặc structured draft -> guard -> END.
- [ ] Greeting/unsupported/missing data có hành vi rõ, không gọi mọi tool;
  mixed policy phần độc lập đủ dữ liệu được trả, giới hạn model/repair đạt.
- Dependencies: AG02, AG06, AG07. Scope M.
- Files: agent/policy_graph.py, agent/prompts.py, agent/knowledge_tools.py,
  infrastructure/langchain_chat.py, tests/test_policy_agent.py.
- Verify: fake trajectory và regression policy; provider smoke riêng khi có
  cấu hình/cap, báo no-key khác quality pass.

#### AG11 — Nối BFF/FastAPI và source viewer

- [ ] POST /bot/chat dùng graph theo flag, strict DTO tương thích, service-auth
  boundary và timeout/abort propagation rõ; không tự sửa customer/admin auth.
- [ ] Source-ID endpoint chỉ mở PDF snapshot registry được phép; source unknown/
  traversal/private bị từ chối; hạ tầng lỗi không thành no_results.
- Dependencies: AG01, AG10. Scope M.
- Files: AI api/routes.py, API chatbot.service.ts, chatbot.controller.ts,
  chatbot.sources.routes.ts, tests/integration/chatbotAgentHttp.test.ts.
- Verify: API contract/integration + AI route tests hiện có; feature-off và
  legacy reply/products vẫn qua. Tách source viewer nếu route wiring vượt scope.

#### AG12 — UI trả lời policy có citation

- [ ] Bot hiện answer parts/source pages/demo label, mở nguồn bằng source ID;
  loading/error/retry giữ draft, không render raw HTML/model URL.
- [ ] Chỉ hiện final sau output guard, keyboard/mobile/source navigation không
  mất hội thoại; không hiển thị suy luận nội bộ.
- Dependencies: AG11. Scope M.
- Files: Bot.tsx, Bot.scss, chatBotService.ts, ChatSources.tsx,
  tests/unit/policyAgentChat.test.tsx.
- Verify: Web tests/typecheck/build, browser policy E2E với actual BFF/AI và
  nguồn demo; tách provider/fake evidence.
- Acceptance xuyên suốt: J01/J07/J09 trong plan, đúng phần dependency đã làm;
  chưa coi security suite hoàn chỉnh trước AG24.

### Checkpoint A — Policy agent

- [ ] PDF -> Qdrant -> graph -> citation/source UI chạy xuyên suốt.
- [ ] Chứng minh tool-loop bound, source guards và no-evidence/error phân biệt.
- [ ] Review milestone và ghi bài học Documents/retriever/graph/tool calling.

### Milestone B — Size, mixed intent và công cụ nghiệp vụ

#### AG13 — Numeric sizing rules

- [ ] Load chart đúng mapping/hash, normalize cm/kg, AND/inclusive ranges;
  một/nhiều/không khớp có kết quả typed, không extrapolate.
- [ ] Bảng demo không tự áp sản phẩm thật; preference không tự chứng minh vừa.
- Dependencies: AG03, AG04, AG01. Scope M.
- Files: sizing/contracts.py, sizing/service.py, sizing/chart_registry.py,
  agent/sizing_tools.py, tests/test_size_advice.py.
- Verify: boundary/overlap/1m68/units thiếu/180cm55kg/unmapped chart/PDF mismatch.

#### AG14 — Mixed-intent agent và business evidence

- [ ] Graph chọn policy/size/product tools theo nhiều intent, typed plan/action;
  canonical product/variants/availability observations có freshness/evidence.
- [ ] Model không thay scope/constraints; unknown stock khác sold out, facts
  trả lời khớp tool, schema/tool loop errors không tạo success giả.
- Dependencies: AG09, AG10, AG13, AG07. Scope M.
- Files: agent/graph.py, agent/intent.py, agent/commerce_tools.py,
  agent/answer_validation.py, tests/test_shopping_agent.py.
- Verify: trajectories hỏi size + đổi trả + tồn, tools đủ nhưng không thừa,
  malicious tool result, no availability, budget exhausted.

#### AG15 — UI size và sản phẩm trong chat

- [ ] Hiện candidate sizes/clarification, cards giá chuẩn, tồn unknown/check time;
  citation cho size/policy, chưa có mapping thì không khẳng định vừa.
- [ ] Suggestions tiếp tục hội thoại, chọn trang sản phẩm không reload mất chat;
  no_results/partial/needs_clarification/error có UX đúng.
- Dependencies: AG12, AG14. Scope M.
- Files: Bot.tsx, SizeAdvice.tsx, Bot.scss, types/chatbot.ts,
  tests/unit/shoppingAgentChat.test.tsx.
- Verify: browser mixed-intent/overlap/out-of-stock, mobile/keyboard và Web checks.
- Acceptance xuyên suốt: J02–J07, không tự tạo product mapping hoặc tồn kho giả
  ngoài fixture/database test để làm ví dụ thành công.

### Checkpoint B — Core shopping agent

- [ ] Agent tự chọn/call được commerce MCP và knowledge tools trong giới hạn,
  giải đủ ba nghiệp vụ, không thêm action ghi.
- [ ] Numeric/citation/permission/facts regression đạt; provider smoke tách biệt.
- [ ] Có sơ đồ graph và bài giải thích routing, observation, evidence, tool schemas.

### Milestone C — Memory và chất lượng retrieval

#### AG16 — Owner-bound conversation và request dedup

- [ ] Express cấp/map guest/customer conversation, trusted internal principal,
  stable clientMessageId, turn lock/CAS và request result replay.
- [ ] Account switch/logout/TTL/cross-user bị chặn; budget reservation không
  tạo lại cho duplicate request. Không tin client thread_id/history.
- Dependencies: AG11, AG02. Scope M.
- Files: API chatbot.session.ts, chatbot.session-store.ts,
  chatbot.controller.ts, chatbot.dto.ts, tests/integration/agentSession.test.ts.
- Verify: concurrent double-submit, stale token/owner, guest->login policy,
  locks expiry và async stale response; chốt session data/retention trước enable.

#### AG17 — Frontend context và identity isolation

- [ ] Gửi conversation/clientMessage/page product context; remember product
  order và giữ ràng buộc follow-up, reset đúng khi identity đổi.
- [ ] Late response không ghi hội thoại mới, retry dùng đúng request ID; không
  persist sensitive chat vào localStorage.
- Dependencies: AG15, AG16. Scope M.
- Files: Bot.tsx, chatBotService.ts, types/chatbot.ts, App.tsx,
  tests/unit/agentConversationIsolation.test.tsx.
- Verify: “mẫu thứ hai/rẻ hơn”, account switch, logout, load/retry và stale result.

#### AG18 — Durable checkpoint và replay

- [ ] Spike module requirements, agent Redis backend riêng tương thích saver;
  typed checkpoint owner/TTL, retention bao gồm blobs/writes, secrets không lưu.
- [ ] Resume auth lại, facts stale recheck, duplicate/replay không reset budget;
  store outage có trạng thái rõ, không silent memory loss; graph/schema/serializer
  compatibility được pin, migration test hoặc thông báo kết thúc phiên cũ.
- Dependencies: AG16, AG17, AG00. Scope M.
- Files: infrastructure/agent_checkpointer.py, agent/graph.py,
  infra agent-memory profile, tests/test_agent_checkpoint.py, checkpoint decision note.
- Verify: backend thật restart/resume/TTL/concurrent turn/cross-owner/serializer;
  version mới/cũ, migration/rollback; không upgrade Redis7.4 shared, không tuyên bố
  InMemory là durable HA.

#### AG19 — Hybrid search tiếng Việt

- [ ] Dense + sparse/BM25 + RRF + metadata scope, index named vectors có version,
  model/tokenizer có pin/license và ingest/query dùng cùng cấu hình.
- [ ] Dense/hybrid/whole-document so trên dev/holdout; filters/parent exceptions
  không mất, serving strategy cấu hình theo evidence.
- Dependencies: AG05, AG06, AG07. Scope M.
- Files: infrastructure/qdrant_knowledge.py, knowledge/hybrid_retrieval.py,
  scripts/ingest_knowledge.py, eval/retrieval_benchmark.py,
  tests/test_hybrid_retrieval.py.
- Verify: Qdrant thật, paraphrase/keyword/size-policy terms tiếng Việt,
  recall/precision/latency/cost report; sparse dependencies tách AG00 follow-up nếu lớn.

#### AG20 — Reranking và context selection benchmark

- [ ] Thử reranker trên candidates, dedup/MMR/context budget có provenance;
  optional query rewrite bảo toàn constraints và tính budget.
- [ ] Báo A/B dense vs hybrid vs rerank, không mất ngoại lệ; chỉ bật serving khi
  benchmark có lợi, học thất bại cũng ghi lý do.
- Dependencies: AG19, AG14. Scope M.
- Files: knowledge/reranking.py, knowledge/context_selection.py,
  eval/retrieval_benchmark.py, tests/test_context_selection.py, retrieval report.
- Verify: holdout riêng, latency/cost và conditions preservation; model/license
  dependency review trước download/provider calls.

#### AG21 — Proactive recommendation có ngữ cảnh

- [ ] Guest welcome + nhu cầu; product-page gợi ý tương tự; personalized chỉ
  dùng identity từ BFF và signals hiện có, không cấp private MCP quyền rộng.
- [ ] Fallback theo ID không gọi là bán chạy/personalized; rate/token cap,
  không auto bật chat/gọi model lặp mỗi render.
- Dependencies: AG14, AG17. Scope M.
- Files: API chatbot.suggestions.ts, AI agent/suggestions.py,
  Web chatBotService.ts, Bot.tsx, tests/unit/agentSuggestions.test.tsx.
- Verify: guest/no-signals/auth/page-change, existing recommendation contract và
  request counts; product data mới không từ cache cá nhân dùng chung.

### Checkpoint C — Context và retrieval

- [ ] Memory đúng owner, durable/resume có tests; constraints follow-up giữ đúng.
- [ ] Hybrid được xây và benchmark, serving lựa chọn có giải thích.
- [ ] Chốt retention, checkpoint backend và thư viện/model phụ trợ trong báo cáo.

### Milestone D — Quan sát, chi phí và release gates

#### AG22 — Logs, distributed tracing và metrics

- [ ] OTel spans xuyên BFF/agent/MCP với run/request/version/status/duration;
  trace redaction mặc định và labels bounded.
- [ ] Không raw input/token/PII/hidden reasoning; có local trace dashboard/fixtures
  xác minh span cha-con và không double count.
- Dependencies: AG02, AG09, AG16. Scope M.
- Files: API observability/agent-tracing.ts, AI core/agent_telemetry.py,
  infrastructure/langchain_callbacks.py, MCP tracing wrapper,
  tests/test_agent_telemetry.py.
- Verify: request integration trace continuity, error span, redaction and metrics
  cardinality; cloud export vẫn tắt.

#### AG23 — Atomic quota và usage/cost ledger

- [ ] Reserve budget trước model/embedding/rerank calls, all retries tính chung,
  per-run/user/day/global caps atomic, không reset bởi replay/checkpoint.
- [ ] Actual usage reconcile, missing/timeout là unknown, price catalog dated/
  currency/unit, cached/reasoning tokens không đếm hai lần; durable append-only
  ledger/recovery khi Redis restart, dedup run/attempt và kill switch.
- Dependencies: AG22, AG16, AG18. Scope M.
- Files: API agent-budget.store.ts, AI agent/budget.py,
  core/model_pricing.py, infrastructure/usage_meter.py,
  tests/test_agent_cost_budget.py.
- Verify: parallel overspend, repair/fallback/429, duplicate spans, unknown charge,
  price changes và capped provider run. Early AG02 caps phải còn trong mọi path.

#### AG24 — Adversarial/security regression suite

- [ ] Test direct/indirect/multi-turn injection, poisoned PDF/catalog/tool,
  MCP schema drift, SSRF, exfiltration, owner/source traversal và output XSS.
- [ ] Báo false refusal trên benign cases, không hứa tuyệt đối; tool policy
  vẫn cưỡng chế quyền kể cả model/detector bị đánh lừa.
- Dependencies: AG14, AG18, AG19, AG23. Scope M.
- Files: eval/adversarial_cases.jsonl, tests/test_agent_security.py,
  API tests/integration/agentBoundarySecurity.test.ts,
  Web tests/unit/agentOutputSafety.test.tsx, security findings note.
- Verify: deterministic authorization/budget/source checks 100% cases, judge chỉ
  hỗ trợ; live adversarial run opt-in không tác động dữ liệu thật.

#### AG25 — Evaluation harness và CI gates

- [ ] Versioned dev/holdout với intent, retrieval, numeric, citation correctness/
  coverage, groundedness, task success, trajectory/budget và false refusal.
- [ ] CI deterministic + MCP/Qdrant/checkpoint infra job; provider eval riêng có cap,
  locks/audit/schema snapshots, report baseline/changes/limits, không self-score-only.
- Dependencies: AG20, AG21, AG23, AG24. Scope M.
- Files: eval/agent_evaluate.py, eval/holdout.jsonl, tests/test_eval_harness.py,
  .github/workflows/ci.yml, docs/ai/agent-evaluation.md.
- Verify: gate demo trong plan, human sample vs judge, seed/dataset pin,
  fake pass không được ghi thành provider pass.
- Coverage report map J01–J12 sang test/eval/evidence hoặc ghi rõ chưa có;
  performance/quality measured baseline tách khỏi threshold đề xuất.

#### AG26 — Deployment, canary và runbook

- [ ] MCP/AI/memory services health/readiness, service auth/network scopes,
  timeout/cancel/circuit breaker, rollout/disable flags và index rollback.
- [ ] Canary/shadow read-only kế hoạch có SLO/cost alert theo đo; runbook index/
  MCP/model/memory outage/cost spike, secrets không nằm image/log; shutdown drain,
  cancel/complete race và usage unknown sau disconnect có kiểm chứng.
- Dependencies: AG25. Scope M.
- Files: compose agent profile, compose.production.yml,
  AI core/config.py, API worker/MCP runtime config,
  docs/ai/agent-operations.md.
- Verify: compose config/start-stop trên demo, denied auth/wrong audience/origin,
  readiness và rollback drill; chưa deploy production tự động từ plan.

### Checkpoint D — Demo release

- [ ] Ba nghiệp vụ chạy actual UI->BFF->LangGraph->MCP/RAG với citations và memory.
- [ ] Quality/security/cost/rollout gates có evidence; test namespace riêng,
  full checks theo phạm vi và giới hạn provider ghi rõ.
- [ ] Nguồn demo hiển thị rõ, production chặn demo, không mở tool ghi.
- [ ] Người dùng review kết quả cụ thể trước chuyển deployment/production scope.

### Milestone E — Lab học nâng cao, tách serving

#### AG27 — Tracing và evaluation tooling có kiểm soát dữ liệu

- [ ] Chọn một LangSmith/Langfuse setup bằng synthetic fixtures; quyết định
  local/cloud, export/redaction/retention/ACL trước bật.
- [ ] Thử một evaluator framework khi hữu ích, so score với human facts,
  chi phí trace/judge tính riêng, có tắt export.
- Dependencies: AG22, AG25. Scope M.
- Files: labs/tracing_demo.py, labs/eval_demo.py,
  tests/test_trace_redaction.py, docs/ai/learning-tracing.md, dev constraints.
- Verify: không dữ liệu thật/secret, export allowlist, local artifact/trace review
  và metric discrepancy report.

#### AG28 — LangGraph HITL và MCP auth lab

- [ ] Sandbox workflow preview/action hash -> approve/reject/interrupt/resume;
  tool ghi chỉ fixture, auth/owner và idempotency vẫn kiểm tra.
- [ ] MCP resources/prompts hoặc OAuth/delegation lab định danh audience/scope;
  không cho prompt/tool description từ xa ghi đè system policy.
- Dependencies: AG18, AG24, AG27. Scope M; tách thành lab HITL và auth nếu vượt 5 file.
- Files: labs/hitl_graph.py, labs/mcp_auth_demo.ts,
  tests/test_hitl_resume.py, labs/fixtures/actions.json, docs/ai/learning-hitl.md.
- Verify: stale/tampered approval, duplicate resume, unauthorized actor,
  code trước interrupt chạy lại an toàn, action hash/version đổi thì approval cũ
  vô hiệu; reject không có side effect, wrong audience; không đổi auth app chính.

#### AG29 — Backlog lab tái sử dụng, thực hiện từng lát

Các lab độc lập sau core; không bulk triển khai hoặc bật tất cả vào serving.

- [ ] **AG29a Long-term preference memory:** opt-in/provenance/update/delete/TTL
  và tenant scope trên fixtures, không tự lưu số đo.
  - Dependencies: AG18, AG24. Files: labs/preference_memory.py,
    tests/test_preference_memory.py, learning note. Scope S.
  - Verify: consent revocation/deletion/cross-owner/poisoning.
- [ ] **AG29b Advanced RAG:** parent-child/multi-query/compression/HyDE lab,
  giữ điều kiện và source, dùng capped budget.
  - Dependencies: AG20, AG25. Files: labs/advanced_rag.py, labs/rag_cases.jsonl,
    tests/test_advanced_rag.py, benchmark note. Scope M.
  - Verify: so baseline/holdout, không mất ngoại lệ, báo chi phí/lợi ích.
- [ ] **AG29c Multi-agent comparison:** policy/size/catalog specialists so với
  single graph trên synthetic data, không tăng quyền tool.
  - Dependencies: AG25. Files: labs/multi_agent.py, tests/test_multi_agent_bounds.py,
    comparison note. Scope S.
  - Verify: task success/latency/cost, total shared budget, source consistency;
    không dùng số agent làm tiêu chí chất lượng.
- [ ] **AG29d Resilience/platform lab:** fault/replay/cache và secret manager/
  image scanning theo bài nhỏ; fine-tuning chỉ nghiên cứu behavior khi có dữ liệu.
  - Dependencies: AG26. Files: labs/fault_injection.py, tests/test_replay_safety.py,
    docs/ai/learning-resilience.md. Scope S.
  - Verify: no duplicate usage/actions, expired cache/version/PII isolation,
    ghi rõ khi chưa có lý do đưa kỹ thuật vào sản phẩm.
