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


class EmbeddingModel(Protocol):
    async def embed_document(self, text: str) -> list[float]: ...

    async def embed_query(self, text: str) -> list[float]: ...


class ProductVectorStore(Protocol):
    async def ensure_collection(self) -> None: ...

    async def upsert(self, store_id: int, product: Product, vector: list[float]) -> None: ...

    async def delete(self, store_id: int, product_id: int) -> None: ...

    async def search(self, store_id: int, vector: list[float], limit: int) -> list[int]: ...
