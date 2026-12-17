"""Model nghiệp vụ độc lập với HTTP, database và model provider."""

from dataclasses import dataclass
from decimal import Decimal


@dataclass(frozen=True, slots=True)
class Product:
    id: int
    name: str
    description: str
    price: Decimal
    images: list[str] | str | None
    category_name: str

    @property
    def primary_image(self) -> str | None:
        if isinstance(self.images, list):
            return self.images[0] if self.images else None
        if isinstance(self.images, str):
            return self.images.split(",", maxsplit=1)[0].strip() or None
        return None


@dataclass(frozen=True, slots=True)
class UserSignal:
    product_id: int
    score: float
