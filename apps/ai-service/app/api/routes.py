"""Endpoint HTTP: nhận DTO, gọi application service và trả kết quả."""

import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, Request

from app.api.chat_dto import ChatResponse, LegacyChatRequest
from app.application.chat import ChatService
from app.application.contracts.chat_result import ChatReply, PublicProduct
from app.application.ports import ChatTurn
from app.application.product_mapper import to_public_product
from app.application.recommendations import REQUEST_SECONDS, RecommendationService

# API xác định shop rồi gửi sang. Không có mặc định, để lời gọi quên shop bị từ chối.
StoreId = Annotated[int, Query(alias="storeId", gt=0, le=9_223_372_036_854_775_807)]


@asynccontextmanager
async def _while_connected(request: Request) -> AsyncIterator[None]:
    """ASGI reports disconnects on receive without cancelling a regular endpoint."""
    handler = asyncio.current_task()
    assert handler is not None

    async def watch() -> None:
        # FastAPI has already read the chat body before entering the handler.
        while (await request.receive())["type"] != "http.disconnect":
            pass
        request.state.client_disconnected = True
        handler.cancel()

    watcher = asyncio.create_task(watch())
    try:
        yield
    finally:
        watcher.cancel()
        await asyncio.gather(watcher, return_exceptions=True)


def create_router(
    recommendations: RecommendationService,
    chat: ChatService,
) -> APIRouter:
    router = APIRouter()

    @router.get("/health/live", tags=["health"])
    async def liveness() -> dict[str, str]:
        return {"status": "ok"}

    @router.get("/recommend/{product_id}", tags=["recommendations"])
    async def recommend_product(
        request: Request,
        product_id: int,
        store_id: StoreId,
        limit: Annotated[int, Query(ge=1, le=50)] = 10,
    ) -> list[PublicProduct]:
        try:
            async with _while_connected(request), asyncio.timeout(REQUEST_SECONDS):
                products = await recommendations.similar_products(store_id, product_id, limit)
        except LookupError as error:
            raise HTTPException(status_code=404, detail=str(error)) from error
        return [to_public_product(product) for product in products]

    @router.get("/recommend-product-for-user", tags=["recommendations"])
    async def recommend_for_user(
        store_id: StoreId,
        user_id: Annotated[int, Query(alias="userId", gt=0)],
        limit: Annotated[int, Query(alias="num", ge=1, le=50)] = 10,
    ) -> dict[str, object]:
        async with asyncio.timeout(REQUEST_SECONDS):
            products = await recommendations.products_for_user(store_id, user_id, limit)
        return {
            "user_id": str(user_id),
            "recommendations": [to_public_product(product) for product in products],
        }

    @router.post("/chat", response_model=ChatResponse, tags=["chat"])
    async def chat_with_customer(
        request: Request, store_id: StoreId, payload: LegacyChatRequest
    ) -> ChatReply:
        history = [ChatTurn(item.role, item.content.strip()) for item in payload.history]
        try:
            async with _while_connected(request):
                return await chat.reply(store_id, payload.message.strip(), history)
        except LookupError as error:
            raise HTTPException(status_code=404, detail=str(error)) from error

    return router
