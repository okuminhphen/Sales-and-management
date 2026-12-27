from dataclasses import dataclass
from typing import Protocol

from app.domain.models import Product, UserSignal


class ChatTurn:
    def __init__(self, role: str, content: str) -> None:
        self.role = role
        self.content = content


class StoreDirectory(Protocol):
    async def find_store_name(self, store_id: int) -> str | None: ...


class ProductRepository(StoreDirectory, Protocol):
    """Mọi hàm chỉ đọc dữ liệu của shop nêu ở tham số đầu tiên."""

    async def list_products(self, store_id: int) -> list[Product]: ...

    async def get_user_signals(self, store_id: int, account_id: int) -> list[UserSignal]: ...


class CatalogSource(Protocol):
    async def list_store_ids(self) -> list[int]: ...

    async def list_products(self, store_id: int) -> list[Product]: ...

    async def find_product_by_id(self, store_id: int, product_id: int) -> Product | None: ...


class ChatModel(Protocol):
    async def reply(
        self, store_name: str, message: str, products: list[Product], history: list[ChatTurn]
    ) -> dict[str, object]: ...


@dataclass(frozen=True)
class DesignReply:
    """Câu trả lời thô. Số token là None khi nhà cung cấp không báo."""

    text: str
    input_tokens: int | None
    output_tokens: int | None


class DesignUnavailable(Exception):
    """Nhà cung cấp trả HTTP 503 trước khi có câu trả lời."""


class DesignModel(Protocol):
    name: str

    async def generate(
        self, instructions: str, data: str, max_output_tokens: int
    ) -> DesignReply: ...


class EmbeddingModel(Protocol):
    async def embed_document(self, text: str) -> list[float]: ...

    async def embed_query(self, text: str) -> list[float]: ...


class ProductVectorStore(Protocol):
    async def ensure_collection(self) -> None: ...

    async def upsert(self, store_id: int, product: Product, vector: list[float]) -> None: ...

    async def delete(self, store_id: int, product_id: int) -> None: ...

    async def search(self, store_id: int, vector: list[float], limit: int) -> list[int]: ...
