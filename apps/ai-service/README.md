# AI service — đọc code từ đâu?

AI service dùng FastAPI, chia trách nhiệm theo hướng Clean Architecture và Ports
& Adapters. Cấu trúc được sắp xếp lại theo yêu cầu người dùng ngày 2026-10-25
(AG01-R). Chatbot hiện vẫn chạy ChatService cũ; AG02/LangGraph chưa triển khai.

## Bắt đầu bằng một request

Trình duyệt gửi câu hỏi qua API Express, rồi Express gọi AI service:

```json
{ "message": "Tôi muốn tìm áo thun", "history": [] }
```

API gửi thêm shop trên URL: `POST /chat?storeId=1`. Thiếu `storeId` thì bị từ chối.

Đọc ba file này trước, mỗi lần chỉ tập trung vào một bước:

1. [api/chat_dto.py](app/api/chat_dto.py): tìm `LegacyChatRequest`. Đây là DTO
   kiểm tra dữ liệu nhận vào, gồm `message` và `history`.
2. [api/routes.py](app/api/routes.py): tìm `chat_with_customer`. Tham số
   `payload: LegacyChatRequest` yêu cầu FastAPI kiểm DTO trước khi gọi service.
3. [application/chat.py](app/application/chat.py): tìm `ChatService.reply`.
   Hàm tìm sản phẩm liên quan, gọi model, rồi đối chiếu kết quả với catalog.

```mermaid
flowchart LR
  Express["Express BFF"] --> DTO["chat_dto.py: kiểm đầu vào"]
  DTO --> Route["routes.py: nhận request"]
  Route --> Service["chat.py: điều phối"]
  Service --> Result["kết quả reply/products"]
  Result --> Response["ChatResponse: serialize HTTP"]
  Response --> Express
```

Khi hiểu ba bước này, đọc tiếp [ports.py](app/application/ports.py) để biết
service yêu cầu model/repository cung cấp những hàm nào. Sau đó mới đọc
[gemini_chat.py](app/infrastructure/gemini_chat.py) để xem cách gọi Gemini cụ thể.

## Bản đồ thư mục

```text
app/
├── main.py                      # Tạo app, lắp dependencies, đóng/mở tài nguyên
├── api/
│   ├── routes.py                # HTTP endpoints
│   ├── chat_dto.py              # DTO request/response chatbot
│   └── request_logging.py       # Middleware request ID, log, lỗi HTTP
├── application/
│   ├── chat.py                  # Xử lý công việc chat
│   ├── recommendations.py       # Xử lý công việc gợi ý sản phẩm
│   ├── catalog_index.py         # Kiểm sự kiện, giữ chỉ mục khớp sản phẩm đang bán
│   ├── ports.py                 # Interface cho model/repository/vector store
│   ├── product_mapper.py        # Product -> dữ liệu kết quả
│   ├── chunking.py              # Helper chia văn bản đã có
│   └── contracts/
│       ├── validation.py        # Quy tắc validation dùng chung
│       ├── chat_result.py       # Kết quả chat/sản phẩm
│       ├── intent.py            # Intent, slots và thông tin còn thiếu
│       ├── answer.py            # Bản nháp, từng phần trả lời, kết quả size
│       ├── evidence.py          # Nguồn knowledge/catalog/availability
│       ├── state.py             # State metadata và budget counters
│       └── tool_inputs.py       # Tham số đầu vào của tools
├── domain/
│   └── models.py                # Product, UserSignal
├── infrastructure/              # Gemini, embedding, PostgreSQL, Qdrant adapters
├── core/                        # Cấu hình và định dạng log
└── scripts/                     # Đồng bộ catalog, nhận sự kiện RabbitMQ

tests/
├── contract_registry.py         # Ghép schema để chạy shared fixtures
├── test_agent_contracts.py      # Kiểm dữ liệu đúng/sai theo contract
├── test_architecture.py         # Kiểm chiều import của domain/application
├── test_request_logging.py      # Kiểm request ID, log và lỗi HTTP
└── ...                         # Chat, HTTP, recommendations, repository, AG00
```

## Mỗi nhóm contract dùng làm gì?

| File | Nội dung cần tìm | Khi nào đọc? |
|---|---|---|
| [chat_dto.py](app/api/chat_dto.py) | LegacyChatRequest, AgentChatRequest, các response HTTP | Học API input/output |
| [validation.py](app/application/contracts/validation.py) | StrictContract, MessageText, EntityId, Money | Muốn biết một field bị giới hạn thế nào |
| [chat_result.py](app/application/contracts/chat_result.py) | ChatReply, PublicProduct, ProductPayload | Học kết quả service và dữ liệu sản phẩm |
| [intent.py](app/application/contracts/intent.py) | IntentResult, IntentSlots | Học phân loại câu hỏi và trích thông tin |
| [answer.py](app/application/contracts/answer.py) | AnswerDraft, AnswerPart, SizeAdvice | Học output model và kết quả size |
| [evidence.py](app/application/contracts/evidence.py) | KnowledgeSource, BusinessSource | Học citation và nguồn dữ liệu |
| [state.py](app/application/contracts/state.py) | AgentStateContract, BudgetUsage | Học trạng thái chạy và giới hạn sử dụng |
| [tool_inputs.py](app/application/contracts/tool_inputs.py) | SearchProductsArgs, MatchSizeArgs… | Học tham số tool calling |

`ChatReply`/`PublicProduct` là TypedDict mô tả kết quả của service khi typecheck.
`ProductPayload` là Pydantic schema strict cho contract agent, có validation khi chạy.
Chúng giữ vai trò khác nhau của luồng hiện tại và contract AG01.

Trong `chat_dto.py`, `ChatResponse` vẫn là serializer của endpoint `/chat` hiện tại.
`LegacyChatResponse`/`AgentChatResponse` là contract strict đã chuẩn bị và được
kiểm bằng shared fixtures với Zod. Không thay `ChatResponse` bằng contract strict
trong đợt di chuyển này, vì như vậy sẽ thay đổi validation của runtime hiện có.

Tên `LegacyChatRequest` được giữ để không đổi định danh schema. Các DTO agent mới
chưa được bật trên endpoint; xem [hướng dẫn AG01](../../docs/ai/ag01-contracts.md).

## Chiều phụ thuộc

- `domain` chỉ chứa model nghiệp vụ, dùng thư viện chuẩn Python.
- `application` dùng domain và các ports; contract có thể dùng Pydantic.
- `api` dùng application để xử lý, biết FastAPI và cách đóng gói HTTP.
- `infrastructure` dùng các kiểu/ports bên trong để giao tiếp provider.
- `main.py` biết các thành phần cụ thể để lắp chúng lại.

Ví dụ: `Product` không còn hàm `to_public_dict`. Hàm
[`to_public_product`](app/application/product_mapper.py) đảm nhiệm việc chuyển ID
sang chuỗi và định dạng giá 4 chữ số thập phân; chat và recommendation dùng chung.
Application/domain không import API; registry gom schema cho test nằm trong tests.

Các file `ports.py`, `routes.py` còn nhỏ nên giữ chung các thành phần liên quan.
Chưa tách mỗi class thành một file, chưa thêm DI framework hay graph mới.
`recommendations.py` vẫn dùng sklearn và cách ranking hiện có; tối ưu retrieval
và tách engine ranking là công việc khác, không thuộc AG01-R.

## Kiểm tra sau thay đổi

Từ `apps/ai-service`, dùng môi trường AG00 đã kiểm chứng:

```powershell
$env:QDRANT_ENABLED="false"
$env:RUN_DATABASE_V2_TESTS="false"
$env:LANGSMITH_TRACING="false"
$env:LANGCHAIN_TRACING_V2="false"
$env:RUN_AGENT_DEPENDENCY_TESTS="true"
& ../../.local-runtime/ag00/.venv-verified/Scripts/ruff.exe check .
& ../../.local-runtime/ag00/.venv-verified/Scripts/mypy.exe app
& ../../.local-runtime/ag00/.venv-verified/Scripts/python.exe -m pytest -q
```

Hướng dẫn môi trường/lock: [AG00](../../docs/ai/ag00-compatibility.md).
Kết quả và giới hạn kiểm chứng: [nhật ký AG01-R](../../docs/ai/learning-log.md).
Các test architecture kiểm import tĩnh; không phải chứng minh mọi hành vi runtime
hoặc mọi dạng dynamic import đều tuân theo phân tầng.

## Đo trợ lý dựng shop trên Gemini thật

Chạy tay từ gốc repo với Node và tsx đã có. Không đưa lệnh này vào CI. Dịch vụ tại `http://127.0.0.1:8010` cần `GEMINI_API_KEY`, `AI_INTERNAL_TOKEN` và tùy chọn `STORE_ASSISTANT_MODEL`. Người vận hành đặt token tạm của riêng máy chủ này trong `.local-runtime/codex/ai-token.txt`. Không dùng dữ liệu thật.

```powershell
$dir = "apps/api/tests/manual/assistant"
node_modules/.bin/tsx.cmd "$dir/run.ts" thu 1 F3,E5
node_modules/.bin/tsx.cmd "$dir/run.ts" before 2
node_modules/.bin/tsx.cmd "$dir/run.ts" sau-sua 3
node_modules/.bin/tsx.cmd "$dir/run.ts" final 1 holdout
node_modules/.bin/tsx.cmd "$dir/report.ts" before sau-sua final
node_modules/.bin/tsx.cmd "$dir/report.ts" --rescore before
Get-Content -Encoding utf8 .local-runtime/assistant/sau-sua.jsonl | ForEach-Object { $_ | ConvertFrom-Json | ConvertTo-Json -Depth 30 }
```

Chạy từng tiến trình một. Tham số lần lượt là tên đợt, số vòng và bộ bài hoặc mã bài. Chạy lại cùng tên để tiếp tục các bước chưa ghi. Dùng tên khác để đo mới. Mỗi dòng trong `.local-runtime/assistant/<đợt>.jsonl` là một bước, có cả yêu cầu, kết quả, chi phí token và lỗi. Giữ nguyên tệp gốc khi sửa tiêu chí. Báo cáo chỉ đọc số liệu đã lưu, dùng với đợt đã chạy đủ.

Lệnh `report.ts --rescore before` chỉ đọc tệp, in cả điểm cũ, điểm mới và các bước đổi điểm. Không cần token, máy chủ hoặc mạng. Báo cáo in các câu cần người đọc kèm mã bước, số bước có vi phạm chắc chắn về chữ và số lỗi mềm theo loại khối. Mỗi phương án tính tối đa một lỗi mềm cho mỗi loại khối. Câu cần đọc và lỗi mềm không làm trượt bài. [Báo cáo bài B](../../docs/platform/evidence/assistant-briefs-2026-12-27.md) tách đợt đầu, đợt đo giữa chừng và đợt sau sửa. Dùng tên đợt mới cho mỗi phiên bản dịch vụ.

Bộ chạy cách các lần gửi ít nhất 16 giây. Sổ `calls.log` dùng chung giữa các đợt, giới hạn 400 lần, dành ba suất trong cửa sổ 61 giây để không quá 8 lần mỗi phút. Header nội bộ `X-Model-Calls` tính cả lần thử lại và lượt sửa. Thiếu bộ đếm thì để trống số gọi và trừ ba suất. Nếu dịch vụ trả 429 hoặc 503, bộ chạy nghỉ ít nhất 65 giây. Không chạy tác vụ khác dùng cùng hạn mức trong lúc đo.

Dịch vụ chỉ thử lại lỗi HTTP 503 của nhà cung cấp, một lần sau 1,5 giây. Thời gian chờ và lượt sửa câu trả lời dùng chung hạn 40 giây. SDK `google-genai` đặt `attempts=1` để không thử chồng. Theo [Google](https://aistudio.google.com/docs/billing#am-i-charged-for-failed-requests), lỗi HTTP 4xx và 5xx vẫn tính hạn mức nhưng không tính phí token. Không tự gửi lại khi gặp 429, hết giờ hay lỗi kết nối.

Log `store_builder.finished` có `rejection_codes` theo thứ tự các câu trả lời bị từ chối, kể cả khi lượt sửa thành công. Ví dụ `["palette", "same_layout"]` nghĩa là bản đầu sai màu, bản sửa trùng bố cục. Danh sách rỗng nếu không phải từ chối câu trả lời nào. Trường này không chứa lời chủ shop, câu trả lời, chi tiết kiểm tra hay giá trị đầu vào.

Đợt `sau-sua` và `final` đã đo trên máy chủ `dccad0371c91`. Tám bài `holdout` đã lộ, từ nay dùng để kiểm tra hồi quy. Dùng tên mới khi đo bản cuối để tránh bỏ qua các bước đã lưu.

Đọc [tiêu chí và giới hạn](../../specs/035-assistant-briefs/spec.md). Test thông thường dùng mô hình giả. Đánh giá với người bán có [hướng dẫn riêng](../../docs/platform/pilot-guide.md).
