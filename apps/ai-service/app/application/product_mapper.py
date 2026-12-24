"""Chuyển Product thành kết quả ứng dụng, giữ ID dạng chuỗi và tiền 4 số lẻ."""

from app.application.contracts.chat_result import PublicProduct
from app.domain.models import Product


def to_search_document(product: Product) -> str:
    """Văn bản đại diện sản phẩm khi tạo vector, dùng chung cho lập chỉ mục và tìm kiếm."""
    return " ".join((product.name, product.category_name, product.description)).strip()


def to_public_product(product: Product) -> PublicProduct:
    return {
        "product_id": str(product.id),
        "name": product.name,
        "description": product.description,
        "price": format(product.price, ".4f"),
        "images": product.images,
        "category_name": product.category_name,
    }
