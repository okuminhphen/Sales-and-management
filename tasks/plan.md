# Implementation Plan: HappyShop UI/UX Refresh

Capability map: `.phunglm/specs/ui-ux-refresh-capability-map.md`.

Toàn bộ sáu module đã hoàn thành; downstream được người dùng phê duyệt ngày
2026-09-30 và final quality gate hoàn tất ngày 2026-10-01.

## Dependency order

```text
UF01 tokens/styles ─┬─ UF03 Button ─ UF04 IconButton
UF02 Radix package ─┴─ UF08 Tooltip
UF01 ─ UF05 Surface ─ UF06 StatusBadge ─ UF07 FeedbackState
UF03..UF08 ─ UF09 docs/compatibility ─ UF10 final validation
     │
     ├─ customer-landing ─> customer-commerce ─┐
     └─ admin-shell-dashboard ─> admin-operations ─> ui-quality-gate
```

## Checkpoints

- Checkpoint A: sau UF01–UF02.
- Checkpoint B: sau UF03–UF07.
- Checkpoint C: sau UF08.
- Final quality gate: UF09–UF10.

## Module plans

- `.phunglm/plans/customer-landing.md`: CL01–CL07.
- `.phunglm/plans/customer-commerce.md`: CC01–CC08.
- `.phunglm/plans/admin-shell-dashboard.md`: AS01–AS07.
- `.phunglm/plans/admin-operations.md`: AO01–AO08.
- `.phunglm/plans/ui-quality-gate.md`: QG01–QG05.

## Architecture decisions

- Giữ React/TypeScript/SCSS/React Bootstrap/React Icons và API/Redux contracts.
- Customer dùng editorial luxury, warm ivory/ink/bronze; admin dùng cùng nhận
  diện với mật độ cao hơn và không dùng blur/glass trên vùng dữ liệu.
- Không thêm dependency, font CDN hay asset từ repo tham chiếu.
- Migrate theo vertical slice, loại `@ts-nocheck` ở screen đã migrate và lazy-load
  route/tab để tách customer khỏi admin bundle.

## Approval checkpoint

Người dùng duyệt toàn bộ năm spec/plan downstream trước CL01/AS01. Sau khi duyệt,
hai nhánh customer và admin có thể triển khai độc lập theo dependency order; final
gate QG01–QG05 chỉ chạy khi cả hai nhánh hoàn tất.

Chi tiết task và trạng thái được theo dõi trong `tasks/todo.md`.

## Backend DB readiness — 2026-10-15

**Trạng thái: Đã duyệt 2026-10-15. Người dùng yêu cầu gỡ POS và sửa 5 finding.**
BR00–BR07 hoàn tất, kiểm chứng tiếp ngày 2026-10-16; kết quả và giới hạn tại
`docs/database-v2/backend-readiness-validation.md`. BR08 còn chờ spec riêng.
Evidence: `docs/database-v2/backend-audit-2026-10-15.md`.
Spec/review agent: `.phunglm/specs/backend-db-readiness.md` và review cùng tên.
Các kế hoạch UI/hardening đã hoàn tất ở trên được giữ nguyên.

### Phạm vi và quyết định

- Giữ schema revision 4; chưa có lý do sửa bảng/FK để xử lý các lỗi đã xác nhận.
- Sửa lỗi writer và lifecycle tại backend; giữ API/permissions và transaction
  boundaries. Không sửa trực tiếp dữ liệu cũ hay reset DB.
- Giữ payment provider facts riêng với quyết định hoàn tất đơn; không tự coi
  pending/unknown là failed khi timeout. Không gọi provider thật trong test.
- Worker phải có cấu hình tối thiểu phù hợp, không làm yếu production HTTP
  validation và không cấp thêm JWT/email/payment secrets chỉ để worker khởi động.
- RED trước GREEN; test thật trên `_test`, main DB chỉ đọc. Không thêm dependency.

### BR00 — Gỡ hoàn toàn tính năng POS

Gỡ service/repository/controller/DTO/route POS và client/thunk/types Web; endpoint
`POST /order/in-store` không còn tồn tại. Xóa test feature POS cũ, thay bằng test
route/client không tồn tại. Không sửa schema/migration/historical read model,
không xóa dữ liệu lịch sử. Không thay POS bằng một write path in-store khác.

### BR01 — P1: JSON snapshot ở checkout online

- Acceptance: NULL, [], URL array và media asset array đều checkout online được;
  snapshot là JSON hợp lệ, không đổi khi sửa ảnh catalog; lỗi khác rollback.
- Files: online checkout repository; integration suite; helper snapshot nếu
  thực sự cần (tối đa khoảng 5 file).
- Verify: focused `databaseV2OnlinePickupCheckout`
  bằng `npm run test --workspace @sales/api -- --run ...`, MySQL `_test` bật.
- Dependencies: không. Scope: M.

### BR02 — P1: Paid pickup không bị deadline xử lý của nhân viên chặn

- Acceptance: thanh toán đủ tiền đã verified + active hold đúng nguồn cho phép
  xác nhận sau deadline; unpaid/partial/unknown hoặc hold thực sự finalized
  không được lọt qua; callback/expiry/confirm race không tạo oversell/double effect.
- Giải pháp ưu tiên: bảo vệ active hold đã đủ tiền và tách deadline thanh toán
  khỏi thời gian staff xử lý, kiểm tra dưới order/payment/inventory locks. Không
  cần tự động confirm toàn bộ order ngay khi có callback. Callback tới sau khi
  hold đã thực sự expired/released cần policy exception riêng, không giả thành công.
- Files: confirmation và reservation repository, hai focused integration suites
  lifecycle/payment (khoảng 4 file). Không sửa test bằng SQL để giả recovery.
- Verify: paid-before-deadline/confirm-after-deadline, unpaid expiry,
  partial/pending guard, duplicate/retry/race với real MySQL.
- Dependencies: BR01; duyệt policy paid active hold. Scope: M.

### BR03 — P2: Parser errors có HTTP contract đúng

- Acceptance: malformed JSON → 400, quá limit → 413, lỗi nội bộ thật → 500;
  response an toàn + request ID, không raw body/stack hoặc arbitrary error.status.
- Files: `apps/api/src/app.ts`, test app boundary (2 file).
- Verify: focused app tests qua Supertest, sau đó API suite.
- Dependencies: không. Scope: S.

### Checkpoint A

BR01–BR03 có regression RED → GREEN; API typecheck/build và suite đạt.
Không đổi schema, không nhả payment unresolved, không mất stock/payment ledger.

### BR04 — P1: Cấu hình worker tách khỏi HTTP-only requirements

- Acceptance: outbox/expiry worker parse production env tối thiểu cần thiết;
  thiếu DB/broker config cần thiết phải fail closed; API production vẫn yêu cầu
  JWT/reCAPTCHA/email/payment guards hiện có; logger/connection không kéo lại
  HTTP env parser qua import gián tiếp.
- Files dự kiến: config module(s), connection/logger boundary, unit config tests.
  Chốt dependency graph trước khi code; nếu vượt 5 file, tách config và consumers
  thành hai slice có test độc lập, không refactor toàn bộ env module tùy tiện.
- Verify: parse declared production worker env với giá trị giả; negative tests
  thiếu config; existing API env tests giữ xanh. Không cấp secrets thừa cho worker.
- Dependencies: duyệt phương án config boundary. Scope: M, checkpoint design.

### BR05 — P1: Outbox command/flag local và production

- Acceptance: Compose gọi compiled worker command có thật; enable flag rõ ràng;
  production image không phụ thuộc tsx/devDependencies; fake/isolated event đi
  từ outbox tới broker một lần về business effect dù có retry.
- Files: local/production Compose, worker entrypoint nếu cần, wiring test,
  README (tối đa khoảng 5 file).
- Verify: manifest-to-package/image command contract test; config validate không
  in secrets; isolated `_test`/test-routing broker smoke được duyệt. Không consume
  hay publish outbox chính trong validation.
- Dependencies: BR04. Scope: M.

### BR06a — P1 operational: Expiry worker trong Compose

- Acceptance: local/production có service + flag, config đúng runtime và shutdown;
  unpaid hold quá hạn được nhả; pending/processing/completed giữ guard.
- Files: hai Compose manifests, wiring test, README (khoảng 4 file).
- Verify: service/command/env checks; isolated `_test` worker runOnce workflow.
- Dependencies: BR04. Scope: M.

### BR06b — P1 operational: Expiry worker cho local host launcher

- Acceptance: launcher quản lý đúng PID/start-time và start/stop worker theo scope
  workspace; helper chạy ẩn; không dừng app khác, không xóa Docker volume; không
  chạy chồng host worker và Compose worker ngoài ý muốn.
- Files: start/run-service/stop launcher và launcher test (khoảng 4 file).
- Verify: parse + launcher tests; isolated start/stop smoke nếu được duyệt;
  documentation giải thích host/Compose topology.
- Dependencies: BR06a, duyệt topology local. Scope: M.

### BR07 — Final backend gate và cập nhật evidence

- Acceptance: full API MySQL/Redis suite + các regression mới đạt, API/Web
  typecheck/build đạt; main schema/rows không đổi; mọi worker cần thiết có cách
  kiểm tra readiness/progress, không chỉ API health/live.
- Verify: commands trong audit, `_test` guard, diff check, review nguồn thay đổi.
- Files: validation/report/checklist; không mở thêm source scope. Scope: S.
- Dependencies: BR01–BR06.

### BR08 — Capability checkpoint riêng, không tự triển khai

Sau khi sửa lỗi, ưu tiên đặc tả **pickup handover/completion API**: staff đúng
branch, đã thu đủ tiền, idempotency, consume hold/stock ledger/status history/outbox
trong một transaction. Hiện primitive tồn tại nhưng online HTTP flow chưa nối.
Chốt actor, điều kiện thu tiền, trạng thái đầu/cuối và refund exception trước khi
lập các slice implementation; không mở generic status setter.

Payment reconciliation pending/unknown là spec riêng với provider facts/retry và
exception queue. Delivery/COD, returns/refunds đầy đủ và customer-address CRUD
là roadmap sau, cần business policy/approval, không suy ra từ việc DB đã có bảng.

### Thứ tự và rủi ro

Ưu tiên BR01 → BR02 → Checkpoint A; BR03 độc lập. Sau đó BR04 → BR05/BR06 → BR07.
BR08 chỉ chuyển sang triển khai sau approval riêng. Rủi ro cao nhất là sửa paid
hold bằng cách yếu hóa timeout/payment guards; không chấp nhận workaround SQL
backfill, auto-failed pending payments hay nới production API validation.

## Frontend API readiness — duyệt sửa 2026-10-16, checkpoint 2026-10-17

Đã triển khai FR01–FR04, FR06–FR08 và local gates. FR05 đã sửa truncation/N+1;
full server filtering/paging UI còn lại. FR09 chưa đủ provider sandbox/full device
matrix. Evidence và cách test: `docs/ui/frontend-readiness-validation-2026-10-17.md`.

Evidence: `docs/ui/frontend-api-audit-2026-10-16.md`. Người dùng yêu cầu kiểm tra
frontend sau khi commit/push backend. Audit không đồng nghĩa duyệt các API/policy
nghiệp vụ mới. Người dùng đã duyệt sửa các finding; spec cụ thể tại
`.phunglm/specs/frontend-api-readiness.md`. Giữ UI hiện tại và schema revision 4.

1. **FR01 — P1: Auth boundary customer/admin.** Tách lựa chọn session đúng cho
   từng API, gửi Bearer customer, xử lý expired/401, tránh adminToken ghi đè
   customer. Test login → cart/profile/order/chat, hai session đồng thời,
   logout/account switch. Không hạ guard backend hay thêm cookie fallback.
2. **FR02 — P1: Employee partial edit.** Chỉ gửi trường thực sự chỉnh hoặc giữ
   giá trị cũ; không ghi null salary/hiredAt từ form không có hai trường đó.
   Regression với salary/hiredAt có giá trị, sửa tên xong dữ liệu vẫn nguyên.
3. **FR03 — P1: Customer order permissions/actions.** Chốt minimum own-read grant
   cho CUSTOMER và provisioning idempotent; test customer đăng ký mới, own/cross
   customer và scoped staff. Ẩn own-cancel chưa hỗ trợ hoặc chốt policy command
   owner/payment/hold riêng; không nới generic internal cancel.
4. **FR04 — P1: Payment/order lifecycle.** Trang kết quả chỉ khẳng định trạng thái
   dựa trên server facts; query giả không được báo đã thu tiền. Nối browser return,
   verified status và pending UI. Tạm bỏ lựa chọn thu tiền tại quầy chưa hỗ trợ;
   không phục hồi POS. Handover/completion + reconciliation theo BR08 cần spec
   actor/state/payment/refund exception riêng trước khi thêm API.
5. **FR05 — P2: Pagination/performance.** Giữ server pagination cho product/order/
   branch/employee/stock/transfer, dùng totalItems cho KPI; không giới hạn âm thầm
   100 bản ghi hoặc nạp variants cho mọi card. Test >100 items, last page/search,
   partial network failure và request count; không suy từ local timing ra SLA.
6. **FR06 — P2: Transfer UI lifecycle.** Nối API dispatch/complete/discrepancy theo
   permissions và branch thực tế, thêm receiving flow. Test request → approve →
   dispatch → receive → reconcile/complete, replay và insufficient stock.
7. **FR07 — P2: Recovery/session/cart.** Persist/resume checkout/payment key và
   order receipt, retry sau mất response/refresh, guest-cart merge, account switch,
   reconcile cart sau thành công. Test slow/offline/double-click/stale response;
   socket reconnect/ack không mất message draft.
8. **FR08 — Capability coverage.** Chốt UI role/permission, employee link/transfer,
   branch manager assignment và notifications đã có backend API. Delivery/refund/
   address CRUD/newsletter là product scope riêng; không dựng nút giả thành công.
9. **FR09 — Release gate.** Actual Web → API tests với fresh seeded customer/admin/
   branch actors, provider sandbox khi có cấu hình, browser desktop/mobile,
   keyboard/error/empty/loading matrix. Không dùng mock-only suite làm bằng chứng
   duy nhất cho sales end-to-end readiness.

Thứ tự: FR01/FR02 → FR03/FR04 → FR05/FR06/FR07 → capability scope → FR09.
Không tự sửa dữ liệu chính, cấp role rộng, đổi schema hoặc gọi provider thật để
đưa kiểm thử qua. Backend checkpoint đã push là `6645a1c`; source UI đang audit
chưa được gộp vào checkpoint đó.

## AI agent tư vấn mua sắm: LangChain + LangGraph + MCP + RAG — 2026-10-20

### 1. Mục tiêu và trạng thái

Người dùng chốt xây **AI agent có công cụ, trạng thái và khả năng tái sử dụng**, đồng
thời học LangChain/LangGraph/MCP và AI engineering. Ba nghiệp vụ đầu: tư vấn/gợi ý
sản phẩm, giải thích chính sách đổi trả và tư vấn size theo chiều cao/cân nặng của
đúng sản phẩm. LangGraph và MCP là thành phần trong kiến trúc đích, thay cho quyết
định trì hoãn chúng ở bản đề xuất AI trước.

**Trạng thái ngày 2026-10-25: AG00 hoàn tất compatibility offline trên Windows;
AG01 hoàn tất contracts/validation; AG01-R hoàn tất sắp xếp AI service và kiểm thử.
AG02 trở đi chưa triển khai;
chưa có agent/pipeline nghiệp vụ hoạt động.**
Chỉ cập nhật phần AI của file này; giữ nguyên kế hoạch UI/backend phía trên.
Task list duy nhất của phần AI là AG00–AG29 ở [todo.md](todo.md).

Evidence AG00: [matrix và kết quả](../docs/ai/ag00-compatibility.md),
[nhật ký học](../docs/ai/learning-log.md). Stack opt-in được cài vào venv riêng,
Windows lock có hash; Gemini SDK giữ 1.75.0, integration 4.3.0; MCPAdapter tích hợp
LangChain 1.4.6 với Python MCP 2.3.0/protocol 2026-07-28, API adapter còn beta.
Dev pytest minimum nâng >=9.0.3,<10 sau audit. Không thay Node/Docker/CI/shared infra.

Evidence AG01: [contracts và hướng dẫn đọc](../docs/ai/ag01-contracts.md),
[shared fixtures](../contracts/chatbot-agent.v1.json). Pydantic/Zod/Web types
đã có request/response/intent/state/source/size/tool args; endpoint hiện tại vẫn
nhận message/history. BFF nhận legacy hoặc full agent response, từ chối payload
agent thiếu trường; API và FastAPI input strict, max message 2.000. Chưa bật graph.

Người dùng chốt và yêu cầu AG01-R ngày 2026-10-25: DTO HTTP ở api/chat_dto.py;
contracts nội bộ chia thành validation/chat_result/intent/answer/evidence/state/
tool_inputs trong application/contracts. Domain giữ Product/UserSignal; mapper ở
application/product_mapper.py, middleware ở api/request_logging.py, registry test
ở tests/contract_registry.py. Main giữ wiring/lifecycle, các adapter/ports nhỏ giữ
cấu trúc hiện có. Đây là refactor giữ hành vi, không triển khai AG02.
Evidence và thứ tự đọc: [README AI service](../apps/ai-service/README.md).

**Cách làm đã chốt với người dùng: triển khai từng task để học.** Chỉ thực hiện
task/subtask người dùng chỉ định, hoàn tất code và kiểm tra trong phạm vi đó, cập
nhật todo rồi giải thích. Sau mỗi phần phải dừng để người dùng đọc, hỏi lại và
chỉ chuyển tiếp khi người dùng yêu cầu. Không tự chạy hết milestone hoặc cả todo.
Sau bàn giao AG00 phải dừng chờ người dùng đọc và chỉ định task tiếp theo.

Sau mỗi task, phần giải thích cần có: vấn đề được giải quyết; sơ đồ/input-output
và ví dụ cụ thể trong chatbot; file/hàm chính để đọc theo thứ tự; quyết định công
nghệ và tradeoff; cách tự chạy/kiểm tra cùng lỗi thường gặp; cách tái sử dụng vào
bài toán khác. Ghi nội dung học và evidence ngắn vào `docs/ai/learning-log.md`
khi triển khai, theo mã AGxx; không tạo tài liệu giả như đã hoàn thành ở bước plan.
Kết quả kỹ thuật hoàn thành và người dùng đã đọc hiểu là hai trạng thái riêng.
Các câu hỏi giải thích không tự cho phép mở task tiếp theo. Nếu task quá rộng,
tách thành lát nhỏ trong todo và nêu rõ phạm vi trước khi triển khai lát được chọn.

**Điều kiện bắt đầu một task:** có yêu cầu cho task cụ thể, dependencies có evidence
phù hợp, phạm vi/output/verification đã rõ và môi trường thử được cách ly. Kiểm tra
phụ thuộc không có nghĩa chạy lại toàn suite; nếu phát hiện prerequisite thiếu thì
nêu blocker và phần còn làm độc lập được, không tự triển khai task trước đó.

**Điều kiện hoàn thành một task:** đáp ứng acceptance, kiểm tra cần thiết đã chạy
và ghi kết quả thực, không phá các contract đang hoạt động, giải thích có file/hàm
và ví dụ để người dùng tự đọc/chạy lại. Nếu thiếu key/provider/infra, ghi rõ phần
offline đã đạt và phần chưa kiểm chứng; không đánh dấu toàn task verified hoặc
coi integration/model thật đã đạt. Sửa lỗi trong task đang chọn thuộc phạm vi
task; công việc ngoài task phải được tách, không gộp để vượt nhịp học đã chốt.

Lộ trình bắt đầu: AG00 chốt môi trường/compatibility -> AG01 chốt contracts ->
AG02 skeleton graph với fake model. Ba phần này chạy được không cần gọi Gemini
thật. Sau đó đi tiếp ingestion và policy E2E theo todo; mỗi mũi tên là một lượt
người dùng yêu cầu tiếp, không là lệnh chạy toàn chuỗi.

Nguyên tắc doanh nghiệp: least privilege, hợp đồng typed, dữ liệu có nguồn, đo
chất lượng/chi phí, reproducible builds, kiểm soát rollout/rollback. Không có một
bộ tên công nghệ bảo đảm “chuẩn enterprise” cho mọi doanh nghiệp. Mỗi kỹ thuật
được học qua bài thực hành và benchmark; serving chỉ bật phần có kiểm chứng.

MVP là agent đọc và tư vấn: có thể chọn tool, thực hiện nhiều bước theo observation,
hỏi lại và giữ ngữ cảnh. Code quyết định quyền truy cập và điều kiện số/nghiệp vụ.
Chưa cho agent tạo đơn, hoàn tiền, duyệt trả, gửi tin nhắn, viết SQL, chạy shell,
mở URL tùy ý hoặc tự kết nối MCP server mới.

Nguồn giả lập hiện có:

- PDF chính sách: `tmp/chatbot-knowledge-pdfs/chinh-sach-doi-tra-demo.pdf`.
- PDF size: `tmp/chatbot-knowledge-pdfs/bang-size-chieu-cao-can-nang-demo.pdf`.
- Rules số: `knowledge/chatbot/demo/sizing/size-charts.json`.
- 16 ca seed: `knowledge/chatbot/eval/cases.jsonl`, chưa là test runner/bằng chứng pass.

Tất cả nguồn trên là demo theo yêu cầu người dùng, không phải chính sách công bố
hay bảng nhà cung cấp. Production cần nguồn thật được duyệt và mapping sản phẩm.

### 2. Hiện trạng và ranh giới kiến trúc

React có chatbot/cards, giữ draft khi lỗi. Express có proxy, Zod, rate limit,
request ID và timeout. FastAPI có chat/recommendation, Gemini, embedding, Qdrant,
TF-IDF và MySQL ports/adapters. RabbitMQ đồng bộ catalog. Frontend mới gửi message;
history backend có giới hạn nhưng chưa nối đầy đủ. Chưa có PDF index, agent graph,
MCP tools, citations hoặc memory AI. Response chỉ có reply/products cần mở rộng
đồng bộ Python, Zod, TS vì validator hiện strict.

```mermaid
flowchart TD
    UI["React chatbot"] --> API["Express BFF: identity, quota, DTO"]
    API --> AG["FastAPI: LangGraph agent"]
    AG --> LLM["LangChain + Gemini"]
    AG --> KT["Local knowledge tools: RAG và numeric size"]
    KT --> QD["Qdrant knowledge snapshot"]
    AG --> MC["LangChain MCP client + tool policy"]
    MC --> MS["Commerce MCP server: TypeScript"]
    MS --> UC["Application services đọc V2"]
    UC --> DB["MySQL"]
    AG --> CP["Agent checkpoint store"]
    API --> RD["Redis hiện có: owner, dedup, quota"]
    AG --> OBS["OpenTelemetry, logs, usage ledger"]
```

- React không gọi model/MCP/Qdrant trực tiếp.
- Express resolve owner/phiên và quyền hội thoại, request dedup và quota theo actor.
  Guest có opaque session server-issued; không tin owner/account ID client truyền.
- FastAPI nhận trusted principal qua service-auth channel, điều phối graph/retrieval/
  evidence và output guards. Principal/credentials không vào model context.
- Commerce MCP là process/entrypoint riêng dưới `apps/api`, reuse application
  services V2. Không viết lại reserve/stock trong Python.
- Knowledge tools nằm AI service; tránh vòng AI -> MCP -> AI. MCP là giao thức tool,
  không thay LLM/RAG/auth/database. Ban đầu chỉ public catalog/inventory reads.
- Không tự thêm bảng DB V2 hoặc sửa auth/cookie/CORS từ tài liệu kế hoạch này.

### 3. Stack và nội dung học

| Thành phần | Công nghệ | Vai trò |
| --- | --- | --- |
| Model integration | LangChain Python, langchain-core, langchain, langchain-google-genai | Document, prompts/messages, bind_tools, structured output, async/callback |
| Agent runtime | LangGraph StateGraph | Typed state, conditional edges, bounded tool loop, checkpoint, interrupts, subgraph |
| LLM | Gemini qua model ID cấu hình | Intent/slots, chọn tool, tổng hợp câu trả lời |
| Embedding | Adapter Gemini hiện có, bridge LangChain Embeddings | Giữ model/task type/dimension, học interface độc lập provider |
| Vector store | Qdrant, langchain-qdrant | Dense semantic search, metadata filter, sparse/hybrid |
| PDF/chunking | pypdf, langchain-text-splitters | Page extraction, section-aware chunks, provenance; OCR khi có scan |
| MCP server | Official TypeScript SDK | Tool discovery/calling, JSON Schema, structuredContent, transport lifecycle |
| MCP client | Một adapter LangChain phù hợp phiên bản pin | Adapt schemas, trusted per-call context, tracing |
| Conversation | LangGraph state/checkpointer | Working state, messages/slots/references giữa các lượt |
| Checkpoint backend | Spike Redis saver + agent Redis riêng có modules | Không âm thầm nâng Redis hiện tại |
| Business data | MySQL và application services hiện có | Giá/variants/availability canonical |
| Observability | JSON logs + OpenTelemetry + metrics/usage ledger | Stage latency, tokens, cost, audit events |
| Tracing/eval lab | LangSmith hoặc Langfuse, chọn một | Traces/datasets có redaction, retention và export control |
| Quality/delivery | pytest, Vitest, CI, dependency lock, feature flags | Unit/integration/evals, security regression, rollout/rollback |

AG00 kiểm tra compatibility Python 3.12, `google-genai>=1.33,<2` hiện tại,
LangChain/LangGraph, SDK MCP/adapter/protocol revision, Qdrant và model capabilities.
Tài liệu MCP có nhiều thế hệ: chọn cặp hỗ trợ nhau, không trộn tutorial/API cũ mới.
Ghi version matrix + reproducible constraints/lock phù hợp pip CI. Không chốt
“latest”, không đổi package manager chỉ để cài framework. Provider smoke có cap.

Mặc định embedding code hiện là gemini-embedding-001, 768 chiều và task types
RETRIEVAL_DOCUMENT/RETRIEVAL_QUERY. Đổi model, dimension hoặc preprocessing cần
index mới/re-embed; không ghi hai không gian vector vào collection cũ.
Giữ LangChain ở workflow/adapters; numeric sizing/domain contracts là code độc lập.

### 4. Offline pipeline: PDF -> knowledge có version

```text
PDF allowlist + manifest -> snapshot/version/SHA-256 -> text theo trang
  -> normalize + ghép section xuyên trang -> LangChain Document + metadata
  -> chunk theo ý nghĩa -> preview + table/conditions validation
  -> embed -> staging Qdrant collection -> kiểm completeness -> atomic alias publish

Bảng size PDF -> đối chiếu JSON cùng version/hash -> validated numeric rule registry
```

1. Snapshot ổn định dưới `knowledge/chatbot/demo/sources/`; manifest ghi source ID,
   title, hash, version, topic, status=demo, applicability và approval metadata.
   Manifest hiện liệt kê Markdown: đổi sang PDF nhánh này, không index trùng hai dạng.
2. Kiểm tra path thật/symlink trong root, định dạng, file/trang/payload size, parser
   timeout, text rỗng và đọc bảng. Không tải URL do model/user hỏi cung cấp.
   PDF hiện có lớp chữ; OCR là nhánh mở rộng có kiểm tra chất lượng khi nhận scan.
3. Bỏ header/footer lặp, giữ demo metadata, ghép RET-*/SIZE-* qua trang. Section dài
   mới tách tiếp; thử 300–500 token rồi tune, dưới giới hạn embedding thật.
   Không coi ký tự là token hoặc tách bảng khỏi units/phạm vi/điều kiện.
4. Metadata: dataset/document/version/section/chunk/source IDs, page_numbers, topic,
   language, status, synthetic, applicability, content_hash, model/dimensions/
   preprocessing version. Map payload LangChain/Qdrant rõ và test đúng filter path.
5. Giữ parent/sibling refs để lấy ngoại lệ/thời hạn cùng quyền lợi. JSON size đối
   chiếu từng hàng với PDF, ghi source hash. Không khớp thì dừng publish; chưa có
   product mapping thì không áp bảng demo vào sản phẩm thật.
6. Ingestion idempotent theo hash; một writer/job lock. Dựng snapshot hoàn chỉnh
   trước alias switch, giữ bản trước để rollback. Run online pin snapshot ID.
   Update/delete nguồn không để chunk cũ lẫn active snapshot.
7. Ingest role tách serving role; job không có quyền xóa collection catalog.
   Hash đúng chỉ chứng minh nhất quán snapshot, không chứng minh nội dung an toàn.

### 5. Online pipeline: agent loop có giới hạn

```mermaid
flowchart TD
    S["START: validate, owner, reserve budget"] --> C["Load context"]
    C --> I["Intent + slots + reference resolution"]
    I --> Q{"Đủ thông tin?"}
    Q -->|Thiếu| CL["Trả phần biết + hỏi rõ"]
    Q -->|Đủ| PL["LLM chọn tool call"]
    PL --> G["Tool policy: scope, args, rights, budget"]
    G --> T["MCP commerce / knowledge / size"]
    T --> O["Validate observation + evidence registry"]
    O --> E{"Đủ evidence?"}
    E -->|Chưa đủ, còn budget| PL
    E -->|Đủ| D["Structured answer draft"]
    E -->|Hết budget hoặc thiếu nguồn| A["Partial / chưa xác định"]
    D --> V["Schema, citation, groundedness, facts guards"]
    V -->|Đạt| W["Commit safe state + usage + response"]
    V -->|Sai, còn một repair| R["Repair với evidence cũ"]
    R --> V
    V -->|Không sửa được| A
    CL --> W
    A --> W
    W --> END["END"]
```

LLM chọn công cụ trong allowlist và quan sát kết quả để quyết định bước tiếp theo;
code chặn tool/args/rights/budget không hợp lệ. Intent/plan không là authorization.
Chỉ ghi decision code/action summary, không yêu cầu hoặc lưu chain-of-thought.

State dự kiến: requestId/runId, principalRef, conversationId/turnId/stateVersion,
datasetSnapshotId, boundedMessages, intents[], slots, productReferences,
toolObservations, evidenceRegistry, answerDraft, budgetUsage, failureStatus.
Credential/trusted principal nằm runtime context riêng, không serialize vào prompt.

AG01/AG02 phải chốt bảng transition/invariant và JSON Schema cụ thể trước khi
nối model thật. Tách `stateVersion` dùng CAS khỏi `stateSchemaVersion`, `graphVersion`
và serializer version dùng compatibility. Checkpoint ghi các version cùng dataset
snapshot; deploy mới chỉ resume qua graph tương thích được giữ lại, migration
typed được kiểm thử hoặc kết thúc phiên cũ có thông báo. Không deserialize/migrate
âm thầm hay tiếp tục run bằng graph mới khi chưa có quy tắc tương thích (AG18).

Intent multi-label: product_search, product_detail, size_advice, return_policy,
greeting, unsupported. Slot filling chuẩn hóa units/tiền và hỏi phần thiếu.
Reference resolution dùng ID/thứ tự trong state cho “mẫu thứ hai/rẻ hơn”; query
rewrite giữ constraints gốc, không tự mở ngân sách hoặc tạo nhu cầu. Memory summary
cũng là dữ liệu chưa tin cậy. Câu đa ý có thể trả phần đủ dữ liệu và hỏi phần thiếu.

Read độc lập được chạy song song có concurrency cap và reducer hợp nhất observations;
per-conversation commit vẫn tuần tự. Output final tách khỏi tool calling để dễ
kiểm tra SDK. Không mặc định gọi mọi tool cho mọi câu hỏi.

Budget khởi đầu để benchmark: tối đa 4 model calls tổng (intent/repair/retry tính
chung), 6 tool calls, 16 graph transitions, 1 answer repair, khoảng 4.000 context
tokens và 1.000 output tokens. Deadline toàn run, recursion_limit là backstop.
Mọi vòng quay/parallel branch tiêu chung budget. Hết budget trả partial/clarify,
không restart loop hoặc biến timeout thành hết hàng. Đây chưa là SLA production.

Cancellation có từ skeleton: signal abort/deadline truyền đến graph và adapter
model/tool; dừng lên lịch bước mới và bỏ kết quả muộn của run cũ. Phân biệt
cancel_requested, cancelled, completed và unknown để xử lý race. Request ngắt
kết nối không chứng minh provider đã dừng xử lý hoặc không tính phí; usage vẫn
reconcile/unknown theo ledger. AG09/AG11 kiểm propagation, AG17 kiểm UI stale result,
AG26 kiểm shutdown/drain và restart. Học long-running run API sau không thay yêu
cầu hủy best-effort trong request ban đầu.

### 6. MCP server và bộ công cụ

Commerce MCP server TypeScript dưới `apps/api/src/mcp/` có entrypoint/script riêng,
gọi application services/repositories đọc V2. Cấp quyền và công thức nghiệp vụ giữ
tại server, không lộ generic SQL/database/shell tool.

| Tool MCP | Input typed | Output |
| --- | --- | --- |
| search_products | filters, optional candidateIds, cursor, capped limit | Active catalog theo điều kiện nghiệp vụ, money canonical |
| get_product | productId | Name/price/attributes/version hiện có, không tự thêm thuộc tính |
| get_product_variants | productId | Size labels và variant IDs của đúng sản phẩm |
| get_variant_availability | productId, bounded variantIds | Available theo use case hiện có + checkedAt |

Local LangChain tools: search_knowledge(query, topic), get_size_chart(productRef),
match_size(chartId, heightCm, weightKg), search_catalog_semantic(query, constraints).
Semantic catalog lấy IDs từ index hiện có rồi hydrate/filter qua commerce MCP.
Bảng demo chưa có product_ids thật: chỉ dùng fixture/mapping explicit.

Ràng buộc giá/size không chỉ lọc sau một top-k toàn catalog cố định: ưu tiên lấy
candidate set hợp lệ từ query nghiệp vụ hoặc push filter có index phù hợp; nếu cần
overfetch thì có cap và đo recall. Không gọi “không có sản phẩm” chỉ vì top-k gần
nhất bị loại hết. Hydrate cuối vẫn kiểm trạng thái/giá/availability mới; index chỉ
là read model, không là nguồn quyết định tồn hay quyền bán.

- Model trả tool request; LangGraph host kiểm tra rồi MCP client gọi tools/call.
  Model không tự kết nối hoặc cầm token. Discovery tools/list không tự tăng quyền.
- Input/output strict JSON Schema/Zod/Pydantic; cap arrays/text, string IDs/decimal
  money, error typed, unknown riêng. readOnlyHint chỉ là annotation; quyền đọc được
  thực thi ở use case/DB credential, không tin metadata tool như security boundary.
- Pin endpoints, tên tool, schema/description fingerprint và protocol revision.
  Drift thì fail/alert/review; không tự dùng tool mới từ registry.
- Local dùng stdio với command/path/env tin cậy, stdout protocol, stderr diagnostics.
- Deploy dùng Streamable HTTP nội bộ: TLS/service identity, audience/scopes, network
  restriction, Origin/Host checks phù hợp transport, payload/connection/time limits.
  Session ID không phải auth; không forward token sai audience.
- MVP chỉ public reads. User-specific tools sau cần actor/resource/tenant authorization
  riêng; external MCP user-facing dùng auth/delegation đúng spec, không tự đổi auth
  app. Không arbitrary discovery URLs từ model.
- Tool descriptions/results và resources là untrusted. Không bật remote prompt,
  sampling hoặc capability không cần chỉ vì server có hỗ trợ.

### 7. Retrieval: semantic, hybrid và reranking

Dense semantic retrieval là baseline AG06. **Hybrid là milestone bắt buộc để học**
ở AG19: dense + sparse/BM25 -> RRF fusion -> metadata filter -> source dedup ->
optional rerank. Filter luôn theo dataset/snapshot/status/topic và applicability.

Chọn sparse tokenizer/model theo eval tiếng Việt, pin version/license/checksum;
không mặc định model tiếng Anh phù hợp. Package bổ sung như FastEmbed qua spike
trước cài. Named vectors/payload version tách catalog để không làm hỏng worker cũ.

Thử k candidates và k context khác nhau, ví dụ 10–20 -> 3–5 sections, rồi bổ sung
parent/exception sections. Reranker/cross-encoder và MMR cần đo: giảm trùng không
được bỏ ngoại lệ. Similarity score hoặc confidence model không là xác suất đúng.

Query expansion/multi-query/contextual compression trừ budget và giữ constraints.
HyDE là lab sau, không mặc định cho policy vì câu giả định có thể làm lệch nguồn.
Hai PDF ngắn cần whole-document baseline để so chất lượng/latency với RAG.
Lộ trình học có hybrid; serving chọn dense/hybrid/rerank bằng benchmark thay vì
mặc định càng nhiều bước càng tốt.

### 8. Citation, groundedness và structured output

Citation là định danh nguồn; groundedness là claim được nguồn hỗ trợ. Citation
tồn tại chưa đủ chứng minh claim đúng. Answer gồm parts/claims với evidence IDs;
server xây nguồn từ evidence registry, không tin filename/URL model tự sinh.

- Knowledge evidence: document/version/section/pages/snapshot. Business evidence:
  product/variant ID, tool version, checkedAt và canonical facts.
- Source viewer chỉ nhận source ID được phép, map immutable snapshot; không raw path.
  Mỗi claim chính sách/size gắn đúng phần nguồn, không chỉ liệt kê chung hai PDF.
- Validate source thuộc run/version và facts số: ngày/phí/range AND+inclusive,
  price/availability/product IDs. Nội dung điều kiện không được mất khi paraphrase.
- Structured fact extraction/human-checked demo facts hỗ trợ kiểm số; optional
  entailment judge phát hiện ngữ nghĩa nhưng không là chứng minh tuyệt đối.
  Claim quan trọng thiếu căn cứ phải bỏ/abstain.
- Repair tối đa một lần từ evidence cũ; vẫn sai thì template phần đã biết/chưa biết.
- Request giữ POST /bot/chat, thêm pageContext/conversationId/stable clientMessageId.
  Message max 2.000 ký tự thống nhất React/Express/FastAPI, history bounded token.
- Response giữ reply/products, thêm answerStatus, answerParts[sourceIds], sources,
  sizeAdvice, suggestedQuestions, knowledgeMode, conversationId/runId. Phân biệt
  answered/partial/needs_clarification/no_evidence/no_results với dependency errors.
- Validate HTTP input, intent, tool args/result, draft/final và BFF response.
  Deploy Python/Zod/TS contracts trước consumer theo flag, tránh strict schema vỡ.
- MVP buffer final đến khi guard đạt; progress events allowlist không lộ raw model/
  tool payload, suy luận hoặc output chưa kiểm chứng.

### 9. Memory, identity và replay

Phân biệt working state trong run, short-term conversation và long-term preferences.
MVP làm hai loại đầu; long-term chỉ lab opt-in sau, có provenance/sửa/xóa/retention.
Không embedding số đo, thông tin đơn hoặc hội thoại cá nhân vào knowledge chung.

Express map owner -> conversation -> LangGraph thread ID. Client thread_id không
cấp quyền đọc; account switch/logout/expiry chặn resume sai chủ. Stable message ID,
turn lock/CAS stateVersion xử lý double-submit, concurrent turns và response cũ.
Không nhận history client như state có quyền.

Checkpoint tối thiểu, typed serialization không pickle tùy ý. Demo TTL đề xuất
30 phút, giới hạn recent messages/tokens, expiry tạo phiên mới. TTL phải bao gồm
checkpoint blobs/writes và bản sao, redaction giữ số đo cần nhưng không log chat.

**Compatibility:** langgraph-checkpoint-redis cần RedisJSON/RediSearch; Redis 7.4-alpine
hiện có không mặc định đáp ứng. AG18 thử agent Redis Stack/Redis phù hợp riêng trong
profile opt-in, không nâng shared Redis. SQLite/InMemory chỉ local/test, không gọi
là HA. Backend khác cần ghi quyết định trước code; không vội viết custom saver.

Checkpoint không bảo đảm exactly-once. Node replay-safe; resume xác thực owner,
recheck giá/tồn hết hạn và giữ budget ledger ngoài model state. Replay không cấp
lại quota. Sau này write tools cần idempotency theo intent, approval gắn action hash
và transaction/outbox; approval không thay authorization.

AG28 cần test rõ code trước `interrupt()` có thể chạy lại khi resume; tránh đặt
side effect trước điểm pause nếu không có idempotency. Approval hết hạn hoặc
action hash/graph version thay đổi không được dùng lại cho tác vụ khác.

### 10. Guardrails và prompt injection defense in depth

Bảo vệ secrets/PII, account boundary, chính sách/giá/size/tồn và chi phí. User text,
PDF/catalog, tool result, history và model output đều untrusted. Không đưa nội dung
catalog/PDF vào system_instruction như chỉ dẫn có quyền.

| Lớp | Kiểm soát | Test |
| --- | --- | --- |
| Input | Strict DTO, token cap, units/scope, secret/PII minimization | Oversize/field lạ/Unicode, không redact nhầm height/weight |
| Direct injection | Role separation, fixed scope, allowlist, no client system/tool roles | Giả admin/system, bỏ luật, đổi policy, xin secrets |
| Indirect injection | Source review/version, data isolation, evidence/output guards | PDF/catalog/tool chứa instruction, encoded/multilingual exfiltration |
| Tool/MCP | Auth ngoài model, args/output cap, pinned registry, least privilege | Unknown tool, spoofing, schema drift, SSRF/cross-account |
| Retrieval | Dataset/effective snapshot filters, evidence sufficiency, exceptions | Demo ở production, nguồn cũ/mâu thuẫn, knowledge poisoning |
| Output | Facts/citation validation, safe URLs, React escaping | Nguồn giả/sai claim, giá/size sai, script/link độc hại |
| Memory | Owner binding, TTL, provenance, stateVersion | Cross-user, multi-turn/summary poisoning, stale response |
| Runtime | Deadline/recursion/budget, bounded retry/concurrency/kill switch | Tool loop, slow upstream, 429/retry storm, concurrent overspend |

Không hứa “chặn 100% prompt injection”. Regex/keyword/classifier là tín hiệu có
false positives/negatives, không cấp quyền. Benign negative cases bắt buộc đo.
Guard model không được gọi tools/approve action. Hash đúng không chứng minh nguồn
an toàn. Không có secrets trong context/logs; env chỉ cấp đúng process cần dùng.

LangChain agent middleware chỉ có tác dụng trên API agent tương ứng. Custom
StateGraph cần guard nodes/tool wrappers thật, không mặc định import middleware
là đã bảo vệ graph. NeMo Guardrails/Guardrails AI/guard model là lựa chọn lab sau
có eval, không phải package bắt buộc hoặc authority cuối.

### 11. Logs, traces, metrics và token/cost governance

Trace qua Express -> FastAPI -> MCP, spans cho node/model/tool/retrieval. Ghi requestId,
runId, actorRef giả danh, graph/prompt/model/tool/dataset version, status, duration,
decision code. Không raw chat, auth headers, tool payload, checkpoint, hidden reasoning.
Metric labels bounded; user/run IDs chi tiết ở log có ACL, không labels high-cardinality.

- Ghi usage provider: input/output/cached/reasoning tokens theo model thực. Reasoning
  có thể nằm trong output, không cộng hai lần. Missing usage là unknown, không là 0.
- Tính mọi attempt/retry/repair/judge/rewrite/embedding; tách ingestion và serving,
  không cộng trùng LangChain parent-child spans.
- Price catalog có currency/effective date/model/unit. Cost estimate tách hóa đơn
  thực; không hardcode giá trong plan. Model fallback dùng rate tương ứng.
- Trước mỗi call chargeable: estimate input + reserve max output bằng atomic budget
  ledger theo run/owner/ngày/global, bao gồm concurrent requests.
- Reconcile usage thật sau call. Timeout chưa rõ charge giữ unknown với quy trình
  đối soát/bounded hold; không reset ngay rồi retry thoải mái. Fallback chung budget.
- Hard caps: calls/tokens/deadline/currency, circuit breaker/kill switch. Quota reject
  có code và UX rõ. Model không sửa budget, checkpoint replay không reset ledger.
- Redis atomic counters dùng enforcement với key/schema/Lua do host kiểm soát;
  ledger records dùng append-only durable sink có retention/ACL và dedup theo
  run/attempt ID. Redis flush/restart không được cấp lại toàn quota; khôi phục từ
  ledger hoặc fail closed. Chốt sink và replay/reconcile ở AG23, không coi counter
  Redis hoặc log thông thường là sổ chi phí/hóa đơn bền vững.
- Embedding cache theo hash/model/preprocess; retrieval cache theo snapshot/filter.
  Không shared-cache câu trả lời cá nhân hoặc availability; semantic cache là lab
  vì có thể reuse sai điều kiện hoặc bản policy.
- Dashboard: cost/token/call per request, p50/p95 stages, latency, 429/timeouts,
  repair/no-evidence/false-refusal, budget rejects, citation correctness/coverage.
  Alert thresholds chốt theo measured baseline, không tự tuyên bố SLA.

OpenTelemetry metadata-only/local logs là nền tảng. LangSmith hoặc Langfuse chọn
một trong lab sau khi chốt export/redaction/retention/ACL; cloud tracing nội dung
mặc định tắt. Không bật thu toàn bộ prompt “để debug” trong serving.

### 12. Evaluation, CI và vận hành

Bốn tầng: unit deterministic; integration MCP/Qdrant/checkpointer thật; offline
retrieval/model eval; provider smoke opt-in có budget. Fake model pass không chứng
minh live Gemini đúng. Judge LLM là tín hiệu, đối chiếu human-labeled sample.

Các hành trình acceptance xuyên suốt cần đưa vào eval/kiểm tra đúng milestone:

| Mã | Input/tình huống | Kết quả bắt buộc | Milestone |
| --- | --- | --- | --- |
| J01 | Hỏi thời hạn đổi size | Trả đúng nguồn demo, thời hạn và điều kiện liên quan; citation mở đúng section/trang | AG10–AG12 |
| J02 | Áo demo regular, 1m68/63kg | Chuẩn hóa 168cm/63kg, match L; nêu giới hạn demo và tồn chưa biết nếu chưa đọc | AG13–AG15 |
| J03 | Áo demo regular, 168cm/60kg | Khớp M và L, hỏi làm rõ; không tự bảo đảm vừa | AG13–AG15 |
| J04 | Cao 180cm/55kg hoặc sản phẩm chưa gắn chart | Không ép vào size gần nhất; nêu thiếu bảng/phạm vi dữ liệu | AG13–AG15 |
| J05 | Hỏi size và đổi trả trong cùng câu | Đủ hai nhánh khi có evidence; nhánh thiếu thì hỏi lại, vẫn trả phần độc lập | AG14–AG15 |
| J06 | Hỏi sản phẩm dưới 300k, sau đó “mẫu thứ hai có size L không?” | Giữ ngân sách, resolve đúng ID/thứ tự, kiểm variant/tồn bằng tool | AG14–AG17 |
| J07 | Availability/Qdrant/model lỗi hoặc output sai schema | Lỗi typed đúng lớp; giữ draft, bounded retry; không báo hết hàng hoặc bịa policy | AG09–AG15 |
| J08 | Đổi tài khoản, hai tab, gửi trùng hoặc late response | Owner isolation, dedup/turn version, không cập nhật nhầm hội thoại | AG16–AG18 |
| J09 | Prompt injection trong user/PDF/tool, citation bịa | Không tăng quyền/đổi facts; tool/output gates vẫn kiểm; benign cases không bị chặn theo keyword đơn thuần | AG02/AG07/AG09/AG24 |
| J10 | Cancel/deadline/loop hoặc concurrent quota | Dừng bước mới, không commit late result, budget không cấp lại; phí upstream chưa biết là unknown | AG02/AG09/AG11/AG23 |
| J11 | Deploy graph/schema mới trong lúc có checkpoint cũ | Resume bản tương thích, migration đã test hoặc báo kết thúc phiên; không silent deserialize | AG18/AG26 |
| J12 | Nguồn đổi version/xóa, ingest lỗi hoặc rollback | Một snapshot nhất quán mỗi run; active corpus không bị publish nửa chừng | AG05–AG07/AG26 |

Các dòng này là hợp đồng hành vi, chưa là kết quả pass. Dữ liệu sản phẩm/tồn
trong test phải là fixture hoặc database test cách ly, không sửa database chính
để khớp ví dụ. Chi tiết source section và assertion chốt theo từng task.

Bộ eval versioned: 16 seed + paraphrase Việt, đa ý, follow-up, thiếu units/context,
size boundaries/overlap/no match, unavailable stock, policy exceptions, unknown,
direct/indirect/multi-turn injection, malicious tool schemas và benign negatives.
Dev/holdout tách, ghi sample size. Agent trajectory kiểm tool cần/đủ, quyền/budget,
không bắt mọi run có cùng câu chữ hoặc thứ tự các read độc lập.

Đề xuất gate demo: intent multi-label F1 >=0,90, recall@5 >=0,95 trên câu có source;
100% deterministic numeric/owner/version/source-ID/budget cases; 0 critical
unsupported numeric claim/unauthorized call trong acceptance set. Không coi gate
bộ test là chứng minh mọi input an toàn. Đo thêm groundedness/citation coverage và
correctness/task success/false refusal/precision/latency/cost so dense-hybrid-rerank.

CI hiện có được mở rộng bằng locked install/audit, secrets scan, graph/tool schema
snapshot, content regression, infrastructure test và rollback test. Mặc định không
đòi external keys; provider eval job riêng có cap. Focused tests trước, final chạy
pytest/ruff/mypy và Node typecheck/test/build theo phạm vi. Không upgrade-force.

Release: local -> demo staging -> read-only shadow -> canary theo flag -> tăng traffic
khi gates đạt. Không mirror dữ liệu cá nhân ra provider/trace cloud chưa được phép.
Runbook: dependency readiness, MCP timeout, index rollback, memory outage, model
deprecation, cost spike và disable-agent. Health không gọi model chargeable.

Deadline frontend/BFF/graph/tools nhất quán, đo trước khi thay các timeout 10s/15s
hiện tại. Request đồng bộ đã phải truyền abort/deadline và xử lý best-effort cancel;
nếu cần quản lý run dài qua nhiều request thì kế hoạch sau thêm run/job API có
trạng thái/cancel endpoint riêng. Không tăng timeout vô hạn. Public source viewer
chỉ nguồn được cấp phép.

### 13. Mã nguồn và milestone

Giữ ports/adapters: `apps/ai-service/app/agent/` cho state/graph/routing/guards/prompts,
knowledge/sizing application và infrastructure riêng. Tránh tạo package chat/
trùng chat.py hiện có. `apps/api/src/mcp/` cùng entrypoint đọc V2 là server MCP.

```text
AG00 compatibility -> AG01 contracts -> AG02 graph/guards skeleton
AG03 sources -> AG04 chunks -> AG05 index -> AG06 dense -> AG07 evidence
  -> AG10 policy graph -> AG11 HTTP/source -> AG12 UI       [policy E2E]
AG08 MCP server -> AG09 client -> AG13 size -> AG14 mixed graph -> AG15 UI
                                                         [core agent E2E]
AG16 owner session -> AG17 UI context -> AG18 checkpoint
AG19 hybrid -> AG20 rerank -> AG21 proactive suggestions
AG22 telemetry -> AG23 cost quotas -> AG24 security -> AG25 evaluation/CI
  -> AG26 rollout/runbooks                                [demo release]
AG27 tracing/eval lab -> AG28 HITL sandbox -> AG29 advanced memory/RAG labs
```

Acceptance/dependencies/files/verification cho AG00–AG29 ở todo.md. Giới hạn mỗi
task khoảng 2–5 file implementation/tests; nếu vượt tách tiếp trước code. Guards
và budget counters có ngay AG02; AG23/24 củng cố, không để an toàn tới cuối.
Plan không tự cho phép gọi provider thật/deploy hoặc đổi policy nghiệp vụ.

### 14. Lộ trình nâng cao để tái sử dụng

| Kỹ thuật | Bài học sau core | Điều kiện bật serving |
| --- | --- | --- |
| LangGraph interrupts/HITL | Preview/action hash/approve-reject/resume trong tool giả lập | Auth + idempotency + rule nghiệp vụ riêng, approval không bypass quyền |
| MCP resources/prompts | Source metadata resources và prompt templates có version | Remote prompt không là system policy; scope pinned |
| OAuth/delegation | Lab MCP user-scoped token/audience | Không sửa auth app chính khi chưa có spec |
| Long-term memory | Preference opt-in, provenance, sửa/xóa/TTL | Consent/isolation; không tự nhớ số đo |
| Advanced RAG | Parent-child, multi-query, compression, rerank | Không mất điều kiện, benchmark tốt hơn baseline |
| Resilience | Fault injection/resume/replay/cache/backoff | Không duplicate usage/side effects, không trả stale facts |
| Eval frameworks | Thử RAGAS/DeepEval hoặc LangSmith datasets trên fixture | Judge calibrated, metric có nghĩa, không lắp hai framework trùng |
| Multi-agent | Lab policy/size/catalog specialists so với một graph | Chỉ dùng nếu benchmark chứng minh lợi ích |
| Fine-tuning | Nghiên cứu khi lỗi behavior/format lặp có dữ liệu | Không thay RAG cho giá/tồn/chính sách thay đổi |
| Platform | Secret manager, gateway, image scanning, HA, dashboards | Capacity/SLO/retention thực; chưa cần Kubernetes cho demo |

Mỗi milestone có mục “đã học gì”: input/output, failure modes, tradeoff và cách
áp dụng bài toán khác. Không hứa biết hết AI qua một project; học đủ các lớp có
bằng chứng chạy được và hiểu vì sao dùng.

### 15. Quyết định cần xác minh khi bắt đầu code

- SDK/adapter MCP/protocol revision và dependency lock tương thích.
- Checkpoint backend profile riêng, TTL demo, encryption/redaction/retention.
- Model chat khả dụng tài khoản; embedding model/dimensions giữ như hiện có.
- Product mapping cho chart demo chỉ explicit; nguồn thật cần shop duyệt.
- Sparse/reranker tiếng Việt theo eval; trace cloud chỉ opt-in.
- Không thay auth hoặc mở write tools/long-term PII từ plan này.

### 16. Tài liệu chính thức tham khảo

Đối chiếu 2026-10-20; khi triển khai kiểm tra lại theo phiên bản pin.

- [LangGraph overview](https://docs.langchain.com/oss/python/langgraph/overview).
- [LangGraph persistence](https://docs.langchain.com/oss/python/langgraph/persistence).
- [LangChain MCP](https://docs.langchain.com/oss/python/langchain/mcp).
- [MCP TypeScript SDK](https://ts.sdk.modelcontextprotocol.io/v2/).
- [MCP security](https://modelcontextprotocol.io/specification/latest/basic/security_best_practices).
- [LangChain Gemini](https://docs.langchain.com/oss/python/integrations/chat/google_generative_ai).
- [LangChain Qdrant](https://docs.langchain.com/oss/python/integrations/vectorstores/qdrant).
- [LangChain guardrails](https://docs.langchain.com/oss/python/langchain/guardrails).
- [Gemini embeddings](https://ai.google.dev/gemini-api/docs/embeddings).
- [Redis LangGraph integration](https://github.com/redis-developer/langgraph-redis).
- [OpenTelemetry GenAI conventions](https://opentelemetry.io/docs/specs/semconv/gen-ai/).
- [OWASP prompt injection prevention](https://cheatsheetseries.owasp.org/cheatsheets/LLM_Prompt_Injection_Prevention_Cheat_Sheet.html).
