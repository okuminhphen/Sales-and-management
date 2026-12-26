"""AG00 compatibility probes; no application agent, live model, or external service."""

import importlib
import os
import socket
from collections.abc import Iterator
from importlib.metadata import version
from pathlib import Path
from typing import Literal, NoReturn

import pytest
from pydantic import BaseModel, ConfigDict

pytestmark = pytest.mark.skipif(
    os.getenv("RUN_AGENT_DEPENDENCY_TESTS") != "true",
    reason="Opt in with RUN_AGENT_DEPENDENCY_TESTS=true after installing the agent lock.",
)


class ProbeReply(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: Literal["ok"]
    text: str


@pytest.fixture(autouse=True)
def offline_only(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    original_connect = socket.socket.connect
    original_connect_ex = socket.socket.connect_ex

    def deny_network(*_args: object, **_kwargs: object) -> NoReturn:
        raise AssertionError("AG00 probes must not connect to a network service")

    def local_connect(sock: socket.socket, address: object) -> None:
        # Windows asyncio builds its internal socketpair over loopback.
        if isinstance(address, tuple) and address[0] in {"127.0.0.1", "::1"}:
            original_connect(sock, address)
            return
        deny_network()

    def local_connect_ex(sock: socket.socket, address: object) -> int:
        if isinstance(address, tuple) and address[0] in {"127.0.0.1", "::1"}:
            return original_connect_ex(sock, address)
        deny_network()

    monkeypatch.setattr(socket.socket, "connect", local_connect)
    monkeypatch.setattr(socket.socket, "connect_ex", local_connect_ex)
    monkeypatch.setattr(socket, "create_connection", deny_network)
    monkeypatch.setenv("LANGSMITH_TRACING", "false")
    monkeypatch.setenv("LANGCHAIN_TRACING_V2", "false")
    monkeypatch.delenv("GOOGLE_GENAI_USE_VERTEXAI", raising=False)
    yield


def test_agent_packages_match_the_declared_pins() -> None:
    import tomllib

    from packaging.requirements import Requirement

    project = tomllib.loads(
        (Path(__file__).parents[1] / "pyproject.toml").read_text(encoding="utf-8")
    )
    for text in project["project"]["optional-dependencies"]["agent"]:
        requirement = Requirement(text)
        assert version(requirement.name) in requirement.specifier

    for module in (
        "langchain",
        "langgraph.graph",
        "langgraph.checkpoint.memory",
        "langchain_google_genai",
        "langchain_qdrant",
        "langchain_text_splitters",
        "langchain.mcp",
        "fastmcp",
        "mcp",
        "pypdf",
    ):
        importlib.import_module(module)


def test_fake_model_prompt_and_structured_output_run_offline() -> None:
    from langchain_core.language_models.fake_chat_models import GenericFakeChatModel
    from langchain_core.output_parsers import PydanticOutputParser
    from langchain_core.prompts import ChatPromptTemplate

    prompt = ChatPromptTemplate.from_messages([("human", "{question}")])
    fake = GenericFakeChatModel(messages=iter(['{"status":"ok","text":"Xin chào"}']))
    chain = prompt | fake | PydanticOutputParser(pydantic_object=ProbeReply)

    assert chain.invoke({"question": "Kiểm tra tiếng Việt"}) == ProbeReply(
        status="ok", text="Xin chào"
    )


def test_structured_output_rejects_unexpected_fields() -> None:
    from langchain_core.exceptions import OutputParserException
    from langchain_core.output_parsers import PydanticOutputParser

    parser = PydanticOutputParser(pydantic_object=ProbeReply)
    with pytest.raises(OutputParserException):
        parser.invoke('{"status":"ok","text":"demo","unexpected":"not allowed"}')


def test_gemini_adapter_builds_tool_and_output_schemas_without_calling_provider() -> None:
    from langchain_core.tools import tool
    from langchain_google_genai import ChatGoogleGenerativeAI

    @tool
    def echo_probe(value: str) -> str:
        """Return the supplied demo value without I/O."""
        return value

    model = ChatGoogleGenerativeAI(
        model="gemini-3.5-flash-lite", api_key="offline-placeholder", max_retries=0
    )
    bound = model.bind_tools([echo_probe])
    structured = model.with_structured_output(ProbeReply, method="json_schema")

    assert bound.kwargs["tools"]
    assert structured is not None
    assert echo_probe.invoke({"value": "demo"}) == "demo"
    # Deliberately no model.invoke(): adapter/schema compatibility is not live model quality.


def test_qdrant_langchain_in_memory_round_trip_preserves_source_metadata() -> None:
    from langchain_core.documents import Document
    from langchain_core.embeddings import DeterministicFakeEmbedding
    from langchain_qdrant import QdrantVectorStore

    store = QdrantVectorStore.from_documents(
        [Document(page_content="Tài liệu thử AG00", metadata={"source_id": "ag00-probe"})],
        DeterministicFakeEmbedding(size=8),
        location=":memory:",
        collection_name="ag00_probe",
    )
    try:
        result = store.similarity_search("Tài liệu thử AG00", k=1)
        assert result[0].page_content == "Tài liệu thử AG00"
        assert result[0].metadata["source_id"] == "ag00-probe"
    finally:
        store.client.close()


@pytest.mark.asyncio
async def test_langchain_mcp_adapter_calls_an_in_memory_protocol_probe() -> None:
    from fastmcp import FastMCP
    from langchain.mcp import MCPAdapter

    server = FastMCP("AG00 compatibility probe")

    @server.tool
    def echo_probe(value: str) -> str:
        """Echo a demo string. This is not a commerce tool or deployed MCP server."""
        return value

    async with MCPAdapter(server) as adapter:
        tools = await adapter.list_tools()
        assert len(tools) == 1
        result = await tools[0].ainvoke({"value": "Xin chào AG00"})
        assert "Xin chào AG00" in str(result)
