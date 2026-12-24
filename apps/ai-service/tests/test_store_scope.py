"""Two shops with look-alike products: chat and recommendations must stay inside one of them."""

from collections.abc import Iterator
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from qdrant_client import AsyncQdrantClient

from app.application.recommendations import RecommendationService
from app.core.config import Settings
from app.domain.models import Product, UserSignal
from app.infrastructure.qdrant_product_store import QdrantProductStore
from app.main import create_app
from tests.fakes import OTHER_STORE, STORE, FakeChatModel, FakeEmbeddings, FakeProductRepository


def product(product_id: int, name: str) -> Product:
    return Product(product_id, name, "cotton mềm", Decimal("100000"), [], "Áo")


OWN = [product(1, "Áo thun trắng"), product(2, "Quần jean"), product(3, "Áo thun đen")]
FOREIGN = [product(11, "Áo thun"), product(12, "Áo thun cotton")]


@pytest.fixture
def model() -> FakeChatModel:
    return FakeChatModel()


@pytest.fixture
def client(model: FakeChatModel) -> Iterator[TestClient]:
    repository = FakeProductRepository(
        {STORE: OWN, OTHER_STORE: FOREIGN},
        {STORE: [UserSignal(1, 1.0)], OTHER_STORE: [UserSignal(11, 1.0)]},
    )
    app = create_app(
        settings=Settings(qdrant_enabled=False), repository=repository, chat_model=model
    )
    with TestClient(app) as test_client:
        yield test_client


def test_chat_gives_the_model_only_products_of_the_shop(
    client: TestClient, model: FakeChatModel
) -> None:
    for store_id, products in ((STORE, OWN), (OTHER_STORE, FOREIGN)):
        response = client.post(
            "/chat", params={"storeId": store_id}, json={"message": "Áo thun cotton"}
        )
        assert response.status_code == 200
        assert {item.id for item in model.seen} == {item.id for item in products}
        assert model.store_name == f"Shop {store_id}"


def test_chat_does_not_answer_for_a_shop_that_does_not_exist(
    client: TestClient, model: FakeChatModel
) -> None:
    response = client.post("/chat", params={"storeId": 999}, json={"message": "Áo"})
    assert response.status_code == 404
    assert model.store_name == ""


def test_similar_products_stay_in_the_shop(client: TestClient) -> None:
    own = client.get("/recommend/1", params={"storeId": STORE})
    assert {item["product_id"] for item in own.json()} == {"2", "3"}
    foreign = client.get("/recommend/11", params={"storeId": STORE})
    missing = client.get("/recommend/999", params={"storeId": STORE})
    assert foreign.status_code == missing.status_code == 404


def test_personal_recommendations_use_products_and_behaviour_of_the_shop(
    client: TestClient,
) -> None:
    for store_id, expected in ((STORE, ["3", "2"]), (OTHER_STORE, ["12"])):
        response = client.get(
            "/recommend-product-for-user", params={"storeId": store_id, "userId": 9}
        )
        assert [item["product_id"] for item in response.json()["recommendations"]] == expected


@pytest.mark.parametrize("store_id", [None, "", "0", "-1", "happyshop", str(2**63)])
def test_every_endpoint_refuses_a_call_without_a_valid_shop(
    client: TestClient, store_id: str | None
) -> None:
    params = {} if store_id is None else {"storeId": store_id}
    calls = [
        client.post("/chat", params=params, json={"message": "Áo"}),
        client.get("/recommend/1", params=params),
        client.get("/recommend-product-for-user", params={**params, "userId": "9"}),
    ]
    assert [response.status_code for response in calls] == [422, 422, 422]


def test_the_shop_cannot_be_named_in_the_chat_body(client: TestClient) -> None:
    response = client.post(
        "/chat",
        params={"storeId": STORE},
        json={"message": "Áo", "storeId": str(OTHER_STORE)},
    )
    assert response.status_code == 422


@pytest.mark.asyncio
async def test_a_large_shop_does_not_push_a_small_one_out_of_semantic_search() -> None:
    crowd = [product(100 + index, f"Áo {index}") for index in range(50)]
    # The query matches every product of the large shop better than the one it should find.
    vectors = {"tìm áo": [1.0, 0.0], "Quần jean Áo cotton mềm": [0.8, 0.6]}
    embeddings = FakeEmbeddings(vectors)
    store = QdrantProductStore("http://unused", None, "scope", 2)
    store._client = AsyncQdrantClient(location=":memory:")
    await store.ensure_collection()
    for item in crowd:
        await store.upsert(OTHER_STORE, item, [1.0, 0.0])
    await store.upsert(STORE, OWN[1], [0.8, 0.6])
    service = RecommendationService(
        FakeProductRepository({STORE: OWN, OTHER_STORE: crowd}), embeddings, store
    )

    result = await service.products_for_query(STORE, "tìm áo", 1)

    assert [item.id for item in result] == [2]
