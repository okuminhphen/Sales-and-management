# AG00: bộ công nghệ và môi trường kiểm chứng

Ngày: 2026-10-20. Phạm vi: dependency compatibility và probes offline cho AI agent.
Không triển khai graph nghiệp vụ, PDF ingestion, MCP commerce server hoặc chatbot mới.

## Kết quả và ranh giới kiểm chứng

AG00 hoàn tất trong phạm vi compatibility offline trên Windows ngày 2026-10-20.

| Kiểm tra trên environment sạch cuối | Kết quả |
| --- | --- |
| Hash-locked wheel install | 138 distributions được cài; thêm pip sẵn của venv là 139 |
| pytest toàn AI service, bật probes agent | 18 passed, 2 skipped, 1 warning beta |
| Smoke probes mới | 6 probes thuộc 18 test pass |
| Ruff | All checks passed |
| mypy app | Không có lỗi trong 22 source files |
| pip check | No broken requirements found |
| pip-audit trên lock cuối | 138 distributions, không báo known vulnerability |

Hai test bị skip thuộc MySQL integration opt-in; không reset hoặc ghi database
chính. Regression chạy với RUN_DATABASE_V2_TESTS=false, QDRANT_ENABLED=false và
tracing cloud tắt. Không có live Gemini/embedding request hoặc phí token AI.

Stack cài trong virtualenv riêng `.local-runtime/ag00/.venv-verified`, không sửa
environment `apps/ai-service/.venv` hiện có. Nhóm `agent` trong pyproject là opt-in;
Docker/CI mặc định chưa bật nhóm này. CI vẫn cài dev dependencies, trong đó pytest
được nâng minimum lên 9.0.3 sau advisory scan. Chưa đổi Node package/lockfile.

Lock `apps/ai-service/requirements-agent-py312-windows.txt` gồm toàn bộ 138 package
runtime/dev/agent với exact versions và SHA-256. Đã cài từ wheel vào environment
sạch; source tree được import bằng working directory khi chạy pytest, không cần
editable install hoặc build project. Lock này được giải/kiểm chứng trên Windows
x64 + CPython 3.12; chưa tuyên bố tương thích Docker/Linux/CI. Không dùng nó làm
universal lock hoặc tự thay deployment hiện có.

## Matrix: đang có, chọn và đã kiểm chứng

| Thành phần | Trước AG00 | Bộ AG00 | Bằng chứng / giới hạn |
| --- | --- | --- | --- |
| Python | CPython 3.12.2 | CPython 3.12.2 x64 | Interpreter và clean install trên Windows |
| Node.js | 24.14.1 | Giữ nguyên | Đọc version, không sửa Node dependency |
| Gemini SDK | google-genai 1.75.0, range <2 | 1.75.0 | Existing adapters import, AI regression; chưa gọi Gemini |
| LangChain | Chưa cài | 1.4.6, extra mcp | Prompt/fake model/parser và MCP adapter imports |
| LangChain core | Chưa cài | 1.6.12 | Documents, fake model, parser, tools, fake embeddings |
| LangGraph | Chưa cài | 1.2.16 | Import graph/checkpointer; graph nghiệp vụ chờ AG02 |
| Gemini integration | Chưa cài | langchain-google-genai 4.3.0 | Khởi tạo bằng dummy key, build tool/JSON schemas offline |
| Qdrant integration | Chưa cài | langchain-qdrant 1.1.0 | In-memory round trip giữ đúng source metadata |
| Qdrant Python client | 1.19.0 | 1.19.1 | Local mode; chưa kiểm client-server production |
| Splitters | Chưa cài | langchain-text-splitters 1.1.3 | Import; chunk quality/PDF pipeline chờ AG04 |
| PDF reader | Chưa ở dependency AI service | pypdf 6.21.1 | Import; parser/chunk tests thuộc AG04 |
| MCP client adapter | Chưa cài | langchain.mcp.MCPAdapter | LangChain tích hợp; API beta, pin và regression test |
| FastMCP / Python MCP SDK | Chưa cài | 4.1.2 / 2.3.0 | List/call toy tool trong memory, protocol 2026-07-28 |
| TypeScript MCP server | Chưa cài | Đề xuất SDK v2 cùng protocol | Chưa pin/install/test TS interop; chốt ở AG08–AG09 |
| pytest | 8.4.2 | 9.1.1 trong lock | Dev range >=9.0.3,<10 sau audit; regression chạy riêng |

Các package base còn lại được resolver khóa cùng snapshot; không tuyên bố version
trong environment cũ và mới giống hệt nhau. Base dependency ranges không thay,
ngoại trừ dev pytest. Giá trị thật của full transitive set nằm trong lockfile.

## Vì sao không lấy mọi package mới nhất

Metadata PyPI tại thời điểm kiểm tra cho biết langchain-google-genai 4.4.2 yêu cầu
google-genai >=2.20,<3, xung đột giới hạn <2 của project. Bản 4.3.0 cho phép SDK
>=1.65,<3, chạy cùng SDK 1.75.0; đã giải dependency và chạy probes để kiểm chứng.
AG00 giữ SDK hiện tại, tránh trộn một bài migration major vào bước môi trường.

Chọn một MCP client adapter tích hợp LangChain, không thêm langchain-mcp-adapters.
Metadata của langchain-mcp-adapters 0.3.2 yêu cầu mcp <2, trong khi stack adapter
tích hợp được kiểm bằng MCP SDK 2.3.0/FastMCP 4.1.2. Hai lựa chọn có các thế hệ API
khác nhau; không trộn ví dụ hoặc tự đổi adapter sau này mà không test lại.

`langchain.mcp` phát LangChainBetaWarning trong smoke test. Bản pin + in-memory
protocol probe giảm rủi ro upgrade âm thầm, không biến beta thành API ổn định.

## Sáu probes: đọc file test theo thứ tự này

File: `apps/ai-service/tests/test_agent_dependencies.py`.

1. `test_agent_packages_match_the_declared_pins`: package đã cài khớp exact pins,
   import được các interface cần dùng. Đây chưa là kiểm chất lượng model.
2. `test_fake_model_prompt_and_structured_output_run_offline`: prompt -> model giả
   trả JSON tiếng Việt -> Pydantic parser -> object typed. Không có request provider.
3. `test_structured_output_rejects_unexpected_fields`: JSON có field ngoài schema
   bị từ chối; mẫu minh họa vì sao có JSON chưa đủ để tin dữ liệu.
4. `test_gemini_adapter_builds_tool_and_output_schemas_without_calling_provider`:
   dummy key cố định, build tool binding và output schema. Không invoke Gemini;
   chưa kiểm model availability, credentials hoặc behavior/structured quality thật.
5. `test_qdrant_langchain_in_memory_round_trip_preserves_source_metadata`: Document
   -> fake vector 8 chiều -> local Qdrant -> Document có source metadata. Vector 8
   chiều chỉ cho test, không thay cấu hình embedding thật 768 chiều của project;
   chưa chứng minh semantic relevance hoặc hybrid quality.
6. `test_langchain_mcp_adapter_calls_an_in_memory_protocol_probe`: FastMCP toy echo
   -> MCPAdapter list/call -> trả string. Không business tool, process deploy,
   Streamable HTTP/OAuth hay TypeScript server; các phần đó chờ AG08–AG09.

Fixture `offline_only` chặn socket remote và `socket.create_connection`, tắt tracing.
Loopback connect chỉ được cho phép vì Windows asyncio tạo socketpair nội bộ. Probes
không yêu cầu MySQL/Redis/Qdrant server, key thật hoặc trace cloud. Trên máy này,
sandbox hạn chế loopback khiến test async treo; chạy với quyền cho local IPC thì
probes đạt. Không sửa/skip assertion để né lỗi môi trường.

## Tự chạy lại trên máy hiện tại

Từ repo root, dùng đúng environment đã kiểm chứng:

```powershell
$env:RUN_AGENT_DEPENDENCY_TESTS = 'true'
$env:RUN_DATABASE_V2_TESTS = 'false'
$env:QDRANT_ENABLED = 'false'
$env:LANGSMITH_TRACING = 'false'
$env:LANGCHAIN_TRACING_V2 = 'false'
Push-Location apps/ai-service
& ../../.local-runtime/ag00/.venv-verified/Scripts/python.exe -m pytest tests/test_agent_dependencies.py -q
Pop-Location
```

Kỳ vọng: 6 passed, có thể có warning adapter beta. Nếu bỏ cờ opt-in, probes được
skip để environment base/CI chưa cài `agent` vẫn chạy các test hiện có. Skip này
không được coi là compatibility pass.

Tái tạo sạch trên Windows x64/Python 3.12, chọn folder mới:

```powershell
python -m venv .local-runtime/ag00/.venv-replay
& .local-runtime/ag00/.venv-replay/Scripts/python.exe -m pip install --only-binary=:all: --require-hashes -r apps/ai-service/requirements-agent-py312-windows.txt
& .local-runtime/ag00/.venv-replay/Scripts/python.exe -m pip check
```

Sau đó thay `.venv-verified` bằng `.venv-replay` trong lệnh test. Cài package cần
network, probes sau cài chạy offline. Không cần đọc/cung cấp API key cho AG00.
`pyproject.toml` là dependency intent; lockfile là snapshot versions/artifacts cụ
thể. Cài `.[dev,agent]` không có lock vẫn có thể resolve transitive version khác.

Lệnh tạo lại lock được dùng, từ root với uv 0.12.15:

```powershell
uv pip compile apps/ai-service/pyproject.toml --extra dev --extra agent --python .local-runtime/ag00/.venv-verified/Scripts/python.exe --output-file apps/ai-service/requirements-agent-py312-windows.txt --generate-hashes --no-emit-package sales-ai-service --no-header --no-annotate --only-binary :all: --cache-dir .local-runtime/ag00/uv-cache --no-progress --quiet
```

uv chỉ dùng làm resolver/installer cho bước kiểm chứng, không chuyển project sang
uv workspace/uv.lock và không sửa Docker/CI. Người dùng có thể tái tạo bằng pip
từ lock đã tạo. AG00 install chỉ wheel, xác minh hash, không chạy build sdists.

## Advisory, license và provenance review

pip-audit 2.9.0 trên lock ban đầu báo PYSEC-2026-1845 (alias CVE-2025-71176) ở pytest
8.4.2: temporary-directory attack trên UNIX, fix_versions từ 9.0.3. Package thuộc
test/dev, không là Gemini/runtime feature; Windows không phải đường khai thác được
advisory mô tả. Nâng dev minimum để lần cài Linux/CI tiếp theo không chọn bản cũ;
lock cuối chọn 9.1.1. Audit cuối: 138 distributions, không báo known vulnerability.

Scan chạy bằng tool environment riêng, `--no-deps --disable-pip` vì input đã là
full pinned transitive lock; không sửa dependency để che finding. Báo cáo local ở
`.local-runtime/ag00/audit-final.json`; audit chỉ bao phủ advisory đã biết tại thời
điểm chạy, không chứng minh package không có mã độc hoặc zero-day.

Lệnh audit từ root (cần network tra advisory, không gọi model):

```powershell
uv tool run --from pip-audit==2.9.0 --python .local-runtime/ag00/.venv-verified/Scripts/python.exe --cache-dir .local-runtime/ag00/uv-cache pip-audit --requirement apps/ai-service/requirements-agent-py312-windows.txt --disable-pip --no-deps --format=json --output .local-runtime/ag00/audit-final.json
```

Đối chiếu nguồn package chính thức với docs LangChain/Google/Qdrant/MCP và metadata
PyPI; không lấy package tên gần giống hoặc repo fork. Các package trực tiếp mới
thuộc các dự án tương ứng. Metadata đã cài: LangChain/core/integrations, LangGraph
và MCP là MIT; FastMCP/Gemini SDK là Apache-2.0; pypdf là BSD-3-Clause. Đây là review
metadata trực tiếp, không phải đánh giá pháp lý toàn bộ dependency tree; giữ notices
và kiểm policy/license inventory khi ship.
SHA-256 xác minh artifact giống lock, không tự chứng minh provenance/uy tín tác giả.
Chưa xác minh attestations mọi wheel, audit Node/server TS hoặc compatibility Linux.

Environment AI cũ vẫn có pytest 8.4.2 vì AG00 không sửa venv đó; minimum trong dev
config và lock mới đã được cập nhật. Đừng hiểu báo cáo audit lock mới là báo cáo
audit mọi environment đang có trên máy.

## Nội dung cần hiểu trước AG01

| Khái niệm | Cách hiểu trong HappyShop |
| --- | --- |
| Provider/LLM | Gemini tạo câu trả lời; quyền truy cập và chất lượng phải kiểm thật sau |
| Framework | LangChain cung cấp interface ghép prompt/model/parser/tools |
| Agent runtime | LangGraph quản lý state và bước chạy; cài runtime chưa tạo agent |
| Protocol | MCP quy định cách client/server công bố và gọi tool |
| Embedding | Biến text thành vector để tìm tương đồng; model giả chỉ dùng kiểm đường nối |
| Vector store | Qdrant lưu/tìm vector và metadata, không quyết giá/tồn đúng |
| Structured output | Kết quả theo schema; vẫn cần validate facts/nghiệp vụ ở các task sau |
| Lock + virtualenv | Lock giúp tái tạo versions, virtualenv cách ly nơi cài dependencies |

Bài tự thử tùy chọn: đổi giá trị text trong probe, giữ status="ok" rồi chạy lại;
thêm field lạ sẽ bị parser reject. Chỉ sửa fixture/test để quan sát, không cần gọi
model thật. Ý tưởng prompt -> typed result và MCP tool interface có thể dùng lại
cho agent tra cứu tài liệu hoặc trợ lý nội bộ sau này.

## Nguồn đối chiếu

- [LangChain Gemini integration](https://docs.langchain.com/oss/python/integrations/chat/google_generative_ai).
- [LangChain MCP](https://docs.langchain.com/oss/python/langchain/mcp).
- [LangChain Qdrant](https://docs.langchain.com/oss/python/integrations/vectorstores/qdrant).
- [PyPI Gemini integration 4.3.0 metadata](https://pypi.org/pypi/langchain-google-genai/4.3.0/json).
- [PyPI Gemini integration 4.4.2 metadata](https://pypi.org/pypi/langchain-google-genai/4.4.2/json).
