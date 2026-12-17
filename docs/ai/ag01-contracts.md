# AG01 — Contract dữ liệu của AI agent

Ngày triển khai: 2026-10-24. Phạm vi được yêu cầu: AG01 trong `tasks/todo.md`.

Cập nhật tổ chức file ngày 2026-10-25 (AG01-R): DTO HTTP nằm ở `api/chat_dto.py`,
contract nội bộ nằm ở `application/contracts/`. Schema/hành vi AG01 giữ nguyên.
Đọc [README AI service](../../apps/ai-service/README.md) nếu muốn bắt đầu từ một request.

## AG01 giải quyết điều gì?

Contract là thỏa thuận về dữ liệu giữa các thành phần: trường nào được nhận,
kiểu dữ liệu gì, giới hạn bao nhiêu và khi nào kết quả bị từ chối. Python dùng
Pydantic để kiểm tra; Express dùng Zod; React có TypeScript types để đọc kết quả.
TypeScript types không thay thế validation khi chương trình đang chạy.

Ví dụ: ID sản phẩm phải là chuỗi `"9007199254740993"`. Nếu gửi số JavaScript,
độ chính xác có thể mất trước khi đến server. Giá dùng chuỗi `"250000.0000"`
theo contract tiền hiện có của project. Model không được tự tạo giá chính thức.

AG01 bổ sung các schema agent và siết validation cho endpoint chat hiện có.
LangChain/LangGraph đã được kiểm chứng dependency ở AG00; bài này dùng Pydantic,
Zod và TypeScript, chưa chạy graph, embedding, model thật hoặc commerce MCP server.

## Đọc code theo thứ tự

1. [Shared fixtures](../../contracts/chatbot-agent.v1.json): đọc `legacy_request`,
   `mixed_intent`, `draft`, `grounded_response`, rồi vài case `invalid`.
2. [Python HTTP DTO](../../apps/ai-service/app/api/chat_dto.py): đọc
   `LegacyChatRequest`, `AgentChatRequest`, `AgentChatResponse`.
   `StrictContract` nằm ở [validation.py](../../apps/ai-service/app/application/contracts/validation.py).
   Contract intent/draft/evidence/state/tool được tách theo
   [bản đồ file](../../apps/ai-service/README.md).
3. [Zod contracts](../../apps/api/src/modules/chatbot/agent-contracts.dto.ts):
   tìm các schema tương ứng. `chatbot.dto.ts` giữ đường import cũ của module.
4. [Frontend types](../../apps/web/src/types/chatbot.ts): xem `AgentChatResponse`
   giữ `reply/products` để UI cũ vẫn đọc được.
5. [Python tests](../../apps/ai-service/tests/test_agent_contracts.py),
   [API tests](../../apps/api/tests/unit/agentContracts.test.ts),
   [HTTP tests](../../apps/api/tests/integration/chatbotRoutes.test.ts) và
   [Web type compatibility](../../apps/web/tests/unit/agentContracts.test.ts).

## Luồng đang hoạt động và điểm nối tương lai

```mermaid
flowchart LR
  Browser["Chat UI: message, history"] --> BFF["Express: strict request validation"]
  BFF --> Python["FastAPI: LegacyChatRequest validation"]
  Python --> Current["ChatService hiện có"]
  Current --> Output["reply + products"]
  Output --> Gate["Express: strict response validation"]
  Gate --> Browser
```

`POST /api/v1/bot/chat` hiện vẫn nhận `message/history`. Request sai trả 400 ở BFF;
gọi trực tiếp AI service với request sai trả 422. BFF kiểm tra response từ AI;
response sai trả lỗi 502 chung theo cơ chế hiện có, không chuyển nguyên payload lỗi.

Contract request agent tương lai có thêm:

```json
{
  "message": "Áo này tôi cao 168cm, nặng 63kg mặc size gì; không vừa đổi được không?",
  "history": [],
  "clientMessageId": "message-1",
  "conversationId": "conversation-1",
  "pageContext": { "productId": "9007199254740993" }
}
```

Đây là ví dụ schema đã chuẩn bị, chưa phải body được bật trên endpoint hiện tại.
`conversationId` và `pageContext` chỉ là tham chiếu do client cung cấp; server vẫn
phải kiểm ownership, tồn tại và phạm vi dữ liệu khi nối memory/tools sau này.
Không nhận `userId`, quyền truy cập, dataset hoặc credentials từ body này.

## Các hợp đồng chính

| Contract | Ý nghĩa và ràng buộc |
|---|---|
| Request | Message trim, không rỗng, tối đa 2.000 codepoint; history tối đa 6 lượt, mỗi lượt 1.000; chỉ role user/assistant |
| IntentResult | Một hoặc nhiều intent trong allowlist; slots cm/kg, product ID, ngân sách; missingFields cho phần cần hỏi lại |
| AnswerDraft | Model đề xuất answerParts, sourceIds, selectedProductIds và câu hỏi tiếp; không được tạo source metadata hoặc budget |
| AgentChatResponse | Server hoàn thiện response có version, runId, nguồn, sizeAdvice; vẫn có reply/products |
| KnowledgeSource | documentId/version, sectionId, trang từ 1, datasetSnapshotId, topic, nhãn demo/approved |
| BusinessSource | product/variant ID, toolVersion và checkedAt UTC millisecond; availability bắt buộc variantId |
| SizeAdvice | matched đúng 1 size; ambiguous ít nhất 2; no_match/chart_unavailable không gợi ý size |
| AgentStateContract | Metadata điều khiển, trạng thái, intent/slots và counters; không chứa token xác thực |
| Tool args | Chỉ nhận tham số nghiệp vụ có giới hạn; không có arbitrary URL, SQL hoặc tên tool tùy ý |

Các object từ chối trường ngoài schema và không ép chuỗi/số/bool tùy tiện.
ID entity dương, không leading zero, không vượt signed BIGINT. Tiền không âm,
tối đa 15 chữ số nguyên và đúng 4 chữ số thập phân. Chiều cao/cân nặng phải là số
hữu hạn, dương, không quá 1.000; đây là giới hạn kỹ thuật, chưa quyết định bảng
người lớn/trẻ em hoặc độ phù hợp của một sản phẩm.

Backend đếm codepoint, nên emoji ngoài BMP không bị tính gấp đôi. UI hiện giữ
`maxLength=2000` và kiểm tra `.length` theo UTF-16; với emoji, UI có thể giới hạn
chặt hơn backend. Không sửa UI trong AG01; phần trải nghiệm nhập liệu thuộc AG12.

Tool input được khai báo cho `search_products`, `get_product`,
`get_product_variants`, `get_variant_availability`, `search_knowledge`,
`get_size_chart`, `match_size`. Chúng chưa có implementation mới. Tool output thực,
MCP registration/lifecycle và quyền gọi sẽ được kiểm chứng trong các task tương ứng.
`candidateIds=[]` phải giữ nghĩa tập rỗng khi triển khai tool, không được đổi thành
truy vấn toàn catalog; `null`/không truyền mới là không có candidate filter.

## Model đề xuất, server quyết định

Ví dụ output draft tương lai từ model:

```json
{
  "answerStatus": "answered",
  "answerParts": [
    { "text": "Theo bảng demo, size gợi ý là L.", "sourceIds": ["sizing-1"] }
  ],
  "selectedProductIds": ["9007199254740993"],
  "suggestedQuestions": []
}
```

Draft này chỉ đề xuất nội dung và tham chiếu. Server phải đối chiếu evidence đã
thu thập trong run, kiểm size/giá/tồn kho và xây `sources/products/sizeAdvice` từ
nguồn thật. Model gửi thêm `sources`, `budgetUsage` hoặc trường lạ vào draft sẽ
bị schema từ chối. Cơ chế đối chiếu nguồn thực tế sẽ triển khai ở AG07/AG10.

Những dữ liệu server phải làm chủ: runId, principal/ownership, snapshot/version,
metadata nguồn, kết quả tool và counters. Opaque ID chỉ giới hạn hình thức;
chuỗi có hình thức đúng vẫn cần lookup/authorization. Danh sách source của một
response là mô tả citation công khai; registry chứa canonical facts/text và
kiểm tra quyền xem nguồn sẽ được triển khai riêng.

## Citation khác groundedness

AG01 kiểm tra cấu trúc:

- `reply` bằng nội dung `answerParts` theo thứ tự, nối bằng hai ký tự xuống dòng.
- Source ID duy nhất; mọi tham chiếu phải có nguồn và không có nguồn không được dùng.
- Knowledge sources cùng snapshot; nhãn demo/approved khớp `knowledgeMode`.
- Citation không nhận raw path/URL; nguồn nghiệp vụ ghi phiên bản tool và thời điểm kiểm.
- Size status khớp số lượng candidateSizes và thông tin chart/version cần thiết.

Những kiểm tra này không chứng minh câu trả lời đúng. Model vẫn có thể viện dẫn
đúng sourceId nhưng diễn giải sai chính sách. Kiểm source thuộc run, claim được
nguồn hỗ trợ, freshness của tồn kho và khớp facts số là phần groundedness/guardrails
sau này. Case tên `grounded_response` là fixture minh họa, không phải kết quả một
bài đánh giá groundedness đã chạy.

`answerStatus` gồm answered/partial/needs_clarification/no_evidence/no_results.
`RunStatus` mô tả vận hành, gồm created/running/waiting_for_user/cancel_requested/
cancelled/completed/failed/unknown. Không biến dependency timeout thành no_results.
`unknown` là kết quả chạy chưa xác định, không phải answerStatus.

## State version và budget

| Trường | Dùng cho |
|---|---|
| stateVersion | Số revision của state, phục vụ CAS/chống ghi đè ở task memory |
| stateSchemaVersion | Phiên bản cấu trúc JSON state |
| graphVersion | Phiên bản workflow graph |
| serializerVersion | Định dạng serialize, hiện json-v1 |
| datasetSnapshotId | Snapshot knowledge dùng cho run |
| budgetUsage | Số model/tool calls, graph transitions, input/output tokens |

`failed` bắt buộc failureCode; `completed` không nhận failureCode. Các counters
phải là số nguyên không âm và có giới hạn. AG01 chưa triển khai CAS, cancellation,
deadline, checkpoint hoặc budget enforcement. AG02 sẽ xây graph state cụ thể,
transition table và guards từ contracts này; context chứa secrets nằm ngoài state
serialize. Usage tiền theo pricing version và log/metrics thuộc task quan sát sau.

## Rollout và quyết định thiết kế

Giữ contract version 1.0 riêng với version tài liệu/snapshot/state. Pydantic và
Zod được khai báo ở từng runtime và kiểm bằng cùng fixtures, tránh thêm codegen
framework trong bài đầu. Tradeoff: phải cập nhật cả hai và mở rộng fixtures khi
schema thay đổi; bộ ví dụ không chứng minh hai thư viện tương đương với mọi input.

BFF chấp nhận response cũ hoặc response agent đầy đủ; response thêm một vài trường
agent nhưng thiếu phần còn lại bị từ chối. Version mới không biết cũng bị từ chối.
Frontend hiện dùng reply/products; hiển thị citation sẽ làm ở AG12.

Trình tự triển khai môi trường khi bật agent sau này:

1. Deploy BFF validator/types tương thích cả response cũ và mới trước producer mới.
2. Deploy Python agent producer sau khi graph/tools/guards đã đạt acceptance.
3. AG11 bật nhánh runtime theo flag; cập nhật request handler để nhận body agent
   và kiểm ownership. AG12 bật UI metadata/citation sau khi endpoint hỗ trợ.
4. Khi rollback producer, response cũ vẫn được validator này chấp nhận. Không gửi
   response mới tới một BFF cũ chỉ biết reply/products vì strict schema sẽ trả 502.

Các thay đổi có tác dụng ngay: API giảm message max từ 5.000 xuống 2.000 để khớp
AI service; hai HTTP boundaries từ chối extra fields và history role giả; Python
trim trước kiểm tra độ dài nên message toàn khoảng trắng bị từ chối sớm.

Fixtures dùng ID nguồn/chart giả để kiểm wire contract, chưa được nối với manifest,
PDF hoặc catalog thật. AG04/AG05 sẽ cấp metadata từ ingestion/registry thực tế.

## Kiểm chứng

- Python đầy đủ: **109 passed, 2 skipped**; skip hai MySQL integration tests.
  Có 86 contract tests, 5 HTTP negative cases mới và smoke tests AG00.
- API: **99 passed** trong 3 file contract/chat HTTP/recommendation proxy.
- Web: **19 passed** trong 4 file contract compatibility/chat regression.
- API typecheck cả base và strict project, Web typecheck, Ruff và mypy app đạt.
- MCP adapter AG00 vẫn cảnh báo beta. Không gọi Gemini, không embedding dữ liệu,
  không kiểm MySQL/Qdrant server/MCP HTTP thật trong bài này.

RED đã quan sát: thiếu schema registry, whitespace input lọt tới service, state
TypeScript nhận extra field, và source chưa có toolVersion. GREEN sau khi sửa.
Type parity được kiểm trong Web strict-null project vì API base còn non-strict;
không nới frontend types hoặc cast để bỏ qua lỗi của Zod inference.

Lệnh tái tạo từ repo root:

```powershell
npm run typecheck --workspace @sales/api
npm run typecheck --workspace @sales/web
npm run test --workspace @sales/api -- tests/unit/agentContracts.test.ts tests/integration/chatbotRoutes.test.ts tests/integration/recommendationProxyRoutes.test.ts
npm run test --workspace @sales/web -- tests/unit/agentContracts.test.ts tests/unit/botFailureRecovery.test.tsx tests/unit/customerCompletionChat.test.tsx tests/unit/customerCompletionChatService.test.ts
```

Lệnh Python từ `apps/ai-service`, dùng môi trường AG00 đã kiểm chứng:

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

Máy Windows này cần chạy các test process ngoài sandbox để subprocess/asyncio
hoạt động; các lần typecheck trong sandbox bị treo đã được dừng và chạy lại.

## Bài đọc sau AG01

Thử giải thích: tại sao `AnswerDraft` không có sources metadata? Tại sao
`stateVersion=2` không có nghĩa schema version 2? Nếu model trích đúng sourceId
nhưng nói sai thời hạn đổi trả, AG01 có phát hiện được không?

Dừng tại AG01 để đọc. AG02 chỉ bắt đầu khi người dùng yêu cầu.
