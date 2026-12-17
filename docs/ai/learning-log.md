# Nhật ký học và triển khai AI agent

## AG00 - Compatibility stack (2026-10-20)

- Trạng thái kỹ thuật: **verified offline trên Windows x64/Python 3.12**.
- Trạng thái giải thích: tài liệu hướng dẫn đã viết; chờ người dùng đọc/hỏi và
  yêu cầu phần tiếp theo. Không tự xác nhận người dùng đã hiểu.
- Phạm vi: cài stack tùy chọn agent trong venv riêng, khóa dependencies, thêm
  smoke probes và kiểm regression. AG01 chưa bắt đầu.
- Báo cáo đầy đủ: [compatibility, cách chạy và bài học](ag00-compatibility.md).

### Mục tiêu và kiến thức chính

Trước khi xây agent, kiểm tra các bộ phận thực sự chạy cùng nhau. LangChain là
bộ giao diện ghép model/prompt/parser/tool; LangGraph là runtime điều phối state;
Gemini là model provider; MCP là giao thức tool; Qdrant là vector store.

Các từ khóa này thuộc các lớp khác nhau. Cài tất cả không tự tạo chatbot mới.
AG00 chứng minh các interface/package tương thích, các task sau nối nghiệp vụ.

### Luồng thử nhỏ

```text
Input thử -> prompt -> fake model trả JSON -> Pydantic parser -> object typed
Tool schema -> Gemini adapter build binding (không gọi model)
Document -> fake embedding -> Qdrant memory -> Document cùng source metadata
LangChain MCPAdapter -> FastMCP toy tool trong memory -> trả chuỗi demo
```

Fake model là test double: đầu ra được đặt trước để kiểm đường nối và parser,
không chứng minh model hiểu câu hỏi. Dummy key trong test không phải secret thật.
Vector 8 chiều chỉ là fixture, cấu hình embedding thật của project vẫn 768 chiều.

### Đọc file theo thứ tự

1. [Báo cáo và hướng dẫn AG00](ag00-compatibility.md): đọc matrix và limits trước.
2. [pyproject.toml](../../apps/ai-service/pyproject.toml): nhóm agent là direct pins,
   nhóm dev có minimum pytest đã vá; các dependency cũ giữ ranges.
3. [test_agent_dependencies.py](../../apps/ai-service/tests/test_agent_dependencies.py):
   đọc test prompt/parser, sau đó Qdrant và MCP; fixture offline_only giữ probes offline.
4. [Lockfile](../../apps/ai-service/requirements-agent-py312-windows.txt): xem một vài
   package và hash để hiểu snapshot; không cần đọc thuộc toàn bộ transitive tree.

### Quyết định và tradeoff

- Dùng integration Gemini 4.3.0 vì chạy với SDK 1.75.0 hiện có; bản integration
  mới nhất tại thời điểm kiểm tra yêu cầu SDK 2.x. Chưa gộp migration major vào AG00.
- Dùng adapter MCP tích hợp LangChain; API beta nên pin/test cụ thể. Chưa chọn
  transport/server TypeScript ở bài này.
- Agent deps opt-in giúp giữ runtime hiện tại; lock Windows tái tạo tốt trên máy
  đang dùng nhưng Linux cần validation/lock phù hợp riêng trước đổi deployment.
- pytest dev được nâng minimum sau audit; audit không bảo đảm không có zero-day.

### Evidence

- RED trước cài: package imports thiếu và agent extra chưa có; thêm config/lock mới.
  Fixture chặn mọi socket ban đầu chặn cả socketpair Windows asyncio, đã sửa cho
  local IPC và vẫn chặn remote connections; không bỏ assertion hoặc bỏ test.
- GREEN cuối: 18 passed, 2 MySQL integration skipped; trong đó 6 smoke probes mới.
- Ruff đạt, mypy app đạt trên 22 source files, pip check đạt.
- pip-audit lock cuối: 138 dependencies, không báo known vulnerability; ban đầu
  finding pytest đã được xử lý trong config/lock mới.
- Lệnh tái tạo/test/audit và scope nằm trong báo cáo AG00. Không có Gemini request,
  không dữ liệu nghiệp vụ bị sửa, không commit/push, không đổi Docker/CI/Node deps.

### Tự kiểm tra và vận dụng

Chạy lại 6 probes theo báo cáo. Thử thêm một field ngoài schema trong JSON fixture
để quan sát parser từ chối. Cách tổ chức dependency intent + lock + offline probe
có thể áp dụng cho agent tài liệu, vận hành nội bộ hoặc một model provider khác.

Câu hỏi tùy chọn: vì sao test model giả pass chưa cho phép kết luận Gemini thật
trả lời đúng? Vì sao MCP tool gọi được chưa có nghĩa tool đã được cấp quyền đọc
mọi dữ liệu? Không bắt buộc trả lời để tiếp tục nếu người dùng chọn bỏ qua.

### Phần chưa kiểm chứng và bước sau

Chưa test Gemini/embedding thật, Qdrant server, MySQL, MCP TS/HTTP/auth, graph/checkpoint,
hybrid quality, Linux/container hoặc toàn bộ supply-chain attestations. AG01 tiếp
theo chốt contracts agent/evidence/tools; chỉ làm khi người dùng yêu cầu.

## AG01 — Contracts và validation — 2026-10-24

Người dùng yêu cầu “tới cái ag01 đi”. Hoàn tất riêng AG01, dừng trước AG02.
Hướng dẫn chính: [ag01-contracts.md](ag01-contracts.md), có ví dụ JSON, sơ đồ,
thứ tự đọc code, rollout order và các phần chưa triển khai.

### Kết quả để học

Contract quy định dữ liệu trao đổi: tên field, kiểu, giới hạn và invariant.
Pydantic kiểm Python, Zod kiểm API, TypeScript mô tả dữ liệu cho frontend.
Một bộ fixtures chung có 28 ví dụ hợp lệ và 56 trường hợp sai, dùng ở hai runtime.

Đã có request agent, intent multi-label/slots, draft model, final response, nguồn
knowledge/catalog/availability, size result, state metadata/budget counters và
args cho 7 tools. ID entity dùng chuỗi signed BIGINT; tiền dùng decimal string
4 chữ số; nguồn có version/pages/snapshot hoặc toolVersion/checkedAt.

Model được đề xuất text, source IDs và selectedProductIds. Server phải xác minh
và cấp metadata nguồn, facts sản phẩm, ownership và counters. Schema ngăn model
gửi những field điều khiển này trong draft, nhưng chưa xác minh ngữ nghĩa claim.

### Thay đổi đang có tác dụng

Endpoint chat hiện có dùng input strict ở Express/FastAPI. Message API giảm từ
5.000 xuống 2.000 để khớp AI service. Whitespace, role system, extra owner/token
fields bị từ chối trước ChatService. Reply/products giữ tương thích; BFF nhận
response legacy hoặc agent đầy đủ, từ chối enrichment thiếu trường/citation sai.
Frontend đã có types mới, chưa có UI citation hoặc request agent đang bật.

### Kiểm chứng và quyết định

- Python đầy đủ trong venv AG00: 109 passed, 2 MySQL tests skipped; gồm 86 contract
  tests và 5 HTTP negative tests mới. Ruff đạt; mypy app đạt trên 23 source files.
- API: 99 passed trong 3 file contract/chat HTTP/recommendation proxy.
- Web: 19 passed trong 4 file contract/chat regression; API/Web typecheck đạt.
- RED: thiếu schema; whitespace lọt vào service; state Zod nhận extra field;
  business source chưa có toolVersion. Sửa implementation rồi kiểm GREEN.
- Type parity chuyển sang Web strict-null project vì API base còn non-strict;
  giữ type chặt thay vì cast/nới type để che lỗi inference. Các lần chạy sandbox
  bị treo đã dừng và chạy ngoài sandbox; đây là giới hạn môi trường kiểm thử.

Chọn schema riêng cho từng runtime + fixtures chung để học rõ từng boundary và
không thêm codegen dependency. BFF consumer hỗ trợ response mới trước khi bật
producer agent sau này. Fixture IDs là ví dụ wire contract, chưa map tới PDF thật.
Không cài thêm package, không có model/provider request, không thay Docker/CI.

### Giới hạn và phần tiếp

Citation hợp lệ về hình thức chưa bảo đảm groundedness. AG01 không triển khai
injection detection, ownership checks, tool execution, budget enforcement, graph,
checkpoint, CAS hay cancellation. Body agent mới chưa được endpoint hiện tại nhận.
UI giữ giới hạn UTF-16 cũ, chặt hơn backend với một số emoji; cải thiện ở AG12.

Thử đọc draft/final response và giải thích vì sao sourceId không phải URL, vì sao
stateVersion khác stateSchemaVersion. Có thể bỏ qua câu hỏi tự kiểm tra nếu muốn.
AG02 dự kiến tạo graph với fake model và guards/budget; chỉ làm khi người dùng yêu cầu.

## AG01-R — Sắp xếp AI service theo trách nhiệm — 2026-10-25

Người dùng đã chốt cây thư mục trong hội thoại và yêu cầu thực thi. Mục tiêu:
dễ tìm DTO/intent/state/tools, giữ chiều phụ thuộc Clean Architecture và giữ nguyên
hành vi chatbot. Không bắt đầu AG02. Hướng dẫn đọc mới:
[README AI service](../../apps/ai-service/README.md).

### Đã di chuyển gì và vì sao?

- HTTP request/response vào `api/chat_dto.py`; route dùng trực tiếp
  `LegacyChatRequest`, không còn alias tên `ChatRequest`.
- 47 định nghĩa trong file contract cũ được phân bổ theo trách nhiệm, giữ nguyên
  thân định nghĩa/validator. Contract nội bộ ở `application/contracts/`:
  validation, chat_result, intent, answer, evidence, state, tool_inputs.
- `PublicProduct`/`ChatReply` ra khỏi domain; `Product.to_public_dict()` trở thành
  `to_public_product()` trong `application/product_mapper.py`. Các route, chat
  service và test fake đều dùng mapper mới.
- Middleware request ID/log/error chuyển từ main sang `api/request_logging.py`;
  logger vẫn là `app.main`. Main giữ tạo app, DI và lifecycle.
- Registry `CONTRACTS` chuyển sang `tests/contract_registry.py`. File tổng hợp
  cũ trong domain đã bỏ; production không import registry test hoặc import ngược API.

Pydantic tiếp tục được dùng trong application contracts; domain chỉ dùng Python
stdlib. Đây là cách áp dụng Clean Architecture thực dụng đã thống nhất. Không
tách thêm ports/adapters vốn nhỏ, không thêm container DI hoặc dependency.

### Học theo một câu hỏi

Với `{ "message": "Tìm áo thun", "history": [] }`, mở `api/chat_dto.py` để xem
dữ liệu được nhận; mở `api/routes.py` để xem endpoint gọi service; mở
`application/chat.py` để theo các bước tìm sản phẩm, gọi model và đối chiếu kết quả.
`product_mapper.py` đóng gói sản phẩm thật thành dữ liệu kết quả. Đến bài intent,
citation hay state mới cần mở file contract tương ứng.

`ChatResponse` của HTTP hiện tại vẫn tồn tại riêng với `LegacyChatResponse`/
`AgentChatResponse` strict của AG01. Gộp chúng trong lúc di chuyển sẽ vô tình đổi
validation của runtime hiện có, nên giữ nguyên trách nhiệm và schema từng loại.

### Kiểm chứng

- Mốc trước refactor: 109 passed, 2 MySQL integration tests skipped.
- Lát mapper/domain: 12 chat/API/recommendation tests passed.
- Architecture guard trước khi chuyển contracts báo RED vì domain import Pydantic;
  sau khi chuyển: 88 contract/architecture tests passed.
- So sánh 17 JSON Schema và toàn bộ OpenAPI với mốc đã lưu trước refactor: khớp hoàn toàn.
- Bộ Python cuối: **115 passed, 2 skipped**. Sáu test thêm bảo vệ chiều import (2),
  request ID/log/error HTTP (3), serialization hai endpoint recommendation (1).
- Ruff đạt; mypy app đạt trên 33 source files; git diff --check đạt.
- Review độc lập không thấy blocker trong code; các link cũ được cập nhật sau review.

Test recommendation kiểm ID vượt JavaScript safe integer, tiền Decimal có 4 số lẻ,
và ảnh kiểu chuỗi cũ. Test middleware kiểm request ID truyền qua/tự sinh, lỗi 500
an toàn và log tương quan. Test architecture chỉ kiểm import tĩnh.

Không chạy model, embedding, MySQL hoặc Qdrant server thật; hai MySQL tests được
skip có chủ đích. AG00 MCP adapter vẫn có cảnh báo beta. Không đổi Node, package
versions, Docker/CI hoặc dữ liệu nghiệp vụ. Các kết quả API/Web của AG01 là evidence
lịch sử; không chạy lại Node tests cho refactor Python giữ nguyên schema này.

Code nằm trên nhánh develop, chưa commit/push. Có sẵn thay đổi khác trong workspace
được giữ nguyên. Dừng ở AG01-R để người dùng đọc; chỉ mở AG02 khi được yêu cầu.
