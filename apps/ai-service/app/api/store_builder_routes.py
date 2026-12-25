"""Hai đường nội bộ của trợ lý dựng cửa hàng. Chỉ API có khóa dịch vụ gọi được."""

import secrets
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Header, HTTPException

from app.application.contracts.store_builder import IntakeRequest, ProposeRequest, Usage
from app.application.store_builder import DesignFailed, StoreBuilderService

_STATUS = {"INVALID_PROPOSAL": 502, "ASSISTANT_UNAVAILABLE": 503, "TIMEOUT": 504}


def create_store_builder_router(service: StoreBuilderService, token: str | None) -> APIRouter:
    def only_the_api(sent: Annotated[str, Header(alias="X-Service-Token")] = "") -> None:
        if not token:
            raise HTTPException(503, detail={"code": "ASSISTANT_UNAVAILABLE", "usage": None})
        if not secrets.compare_digest(sent.encode(), token.encode()):
            raise HTTPException(401, detail={"code": "WRONG_SERVICE_TOKEN", "usage": None})

    router = APIRouter(
        prefix="/internal/store-builder",
        tags=["store-builder"],
        dependencies=[Depends(only_the_api)],
    )

    @router.post("/intake")
    async def intake(payload: IntakeRequest) -> dict[str, Any]:
        try:
            return _answer(*await service.intake(payload))
        except DesignFailed as failure:
            raise _refusal(failure) from failure

    @router.post("/propose")
    async def propose(payload: ProposeRequest) -> dict[str, Any]:
        try:
            return _answer(*await service.propose(payload))
        except DesignFailed as failure:
            raise _refusal(failure) from failure

    return router


def _answer(result: Any, usage: Usage) -> dict[str, Any]:
    # Tên của gợi ý có thể là null và vẫn phải có mặt.
    body = result.model_dump(by_alias=True)
    return {
        "result": body if body["outcome"] == "suggestion" else _filled(body),
        "usage": usage.model_dump(),
    }


def _filled(value: Any) -> Any:
    if isinstance(value, dict):
        return {key: _filled(item) for key, item in value.items() if item is not None}
    return [_filled(item) for item in value] if isinstance(value, list) else value


def _refusal(failure: DesignFailed) -> HTTPException:
    usage = failure.usage.model_dump() if failure.usage else None
    return HTTPException(_STATUS[failure.code], detail={"code": failure.code, "usage": usage})
