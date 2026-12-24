from app.application.ports import ChatTurn
from app.application.product_mapper import to_public_product
from app.domain.models import Product, UserSignal

STORE = 1
OTHER_STORE = 2


class FakeProductRepository:
    """Keeps the products and signals of each shop apart, as PostgreSQL does."""

    def __init__(
        self,
        products: dict[int, list[Product]],
        signals: dict[int, list[UserSignal]] | None = None,
    ) -> None:
        self.products = products
        self.signals = signals or {}

    async def list_store_ids(self) -> list[int]:
        return sorted(self.products)

    async def find_store_name(self, store_id: int) -> str | None:
        return f"Shop {store_id}" if store_id in self.products else None

    async def list_products(self, store_id: int) -> list[Product]:
        return self.products.get(store_id, [])

    async def find_product_by_id(self, store_id: int, product_id: int) -> Product | None:
        products = await self.list_products(store_id)
        return next((product for product in products if product.id == product_id), None)

    async def get_user_signals(self, store_id: int, account_id: int) -> list[UserSignal]:
        del account_id
        return self.signals.get(store_id, [])


class FakeChatModel:
    def __init__(self) -> None:
        self.seen: list[Product] = []
        self.store_name = ""

    async def reply(
        self, store_name: str, message: str, products: list[Product], history: list[ChatTurn]
    ) -> dict[str, object]:
        del history
        self.store_name = store_name
        self.seen = products
        return {
            "reply": f"Echo: {message}",
            "products": [to_public_product(product) for product in products[:1]],
        }


class FakeEmbeddings:
    """Gives every text the same vector unless the test names one."""

    def __init__(self, vectors: dict[str, list[float]] | None = None) -> None:
        self.vectors = vectors or {}
        self.failures = 0

    async def embed_document(self, text: str) -> list[float]:
        if self.failures:
            self.failures -= 1
            raise ConnectionError("embedding provider unavailable")
        return self.vectors.get(text, [1.0, 0.0])

    async def embed_query(self, text: str) -> list[float]:
        return self.vectors.get(text, [1.0, 0.0])
