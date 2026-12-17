from app.application.ports import ChatTurn
from app.application.product_mapper import to_public_product
from app.domain.models import Product, UserSignal


class FakeProductRepository:
    def __init__(
        self,
        products: list[Product],
        signals: list[UserSignal] | None = None,
    ) -> None:
        self.products = products
        self.signals = signals or []

    async def list_products(self) -> list[Product]:
        return self.products

    async def find_product_by_id(self, product_id: int) -> Product | None:
        return next((product for product in self.products if product.id == product_id), None)

    async def get_user_signals(self, account_id: int) -> list[UserSignal]:
        del account_id
        return self.signals


class FakeChatModel:
    async def reply(
        self, message: str, products: list[Product], history: list[ChatTurn]
    ) -> dict[str, object]:
        del history
        return {"reply": f"Echo: {message}", "products": [to_public_product(products[0])]}
