"""HTTP request IDs, completion logs, and safe responses for uncaught errors."""

import logging
import time
from collections.abc import Awaitable, Callable
from uuid import uuid4

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from starlette.responses import Response


def register_request_logging(application: FastAPI, logger: logging.Logger) -> None:
    """Install transport middleware; the composition root owns logger configuration."""

    @application.middleware("http")
    async def log_request(
        request: Request,
        call_next: Callable[[Request], Awaitable[Response]],
    ) -> Response:
        request_id = request.headers.get("x-request-id") or str(uuid4())
        started_at = time.perf_counter()
        try:
            response = await call_next(request)
        except Exception as error:
            # Starlette reports a cancelled downstream handler as a missing response.
            if (
                getattr(request.state, "client_disconnected", False)
                and isinstance(error, RuntimeError)
                and error.args == ("No response returned.",)
            ):
                response = Response(status_code=499)
            else:
                logger.exception(
                    "http.request.failed",
                    extra={
                        "request_id": request_id,
                        "method": request.method,
                        "path": request.url.path,
                        "error": error,
                    },
                )
                response = JSONResponse(
                    status_code=500,
                    content={
                        "error": {
                            "code": "INTERNAL_ERROR",
                            "message": "Internal server error",
                            "requestId": request_id,
                        }
                    },
                )

        response.headers["X-Request-ID"] = request_id
        logger.info(
            "http.request.completed",
            extra={
                "request_id": request_id,
                "method": request.method,
                "path": request.url.path,
                "status_code": response.status_code,
                "duration_ms": round((time.perf_counter() - started_at) * 1000),
            },
        )
        return response
