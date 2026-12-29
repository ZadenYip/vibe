import logging

from fastapi import FastAPI, Request, status
from fastapi.responses import JSONResponse
from redis.exceptions import ConnectionError as RedisConnectionError, TimeoutError as RedisTimeoutError
from sqlalchemy.exc import DBAPIError, InterfaceError, OperationalError, TimeoutError

from v1.auth.error.errors import SessionIdCollisionError


logger = logging.getLogger(__name__)


def register_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(RedisConnectionError)
    @app.exception_handler(RedisTimeoutError)
    @app.exception_handler(TimeoutError)
    @app.exception_handler(DBAPIError)
    async def handle_dependency_failure(request: Request, exc: Exception) -> JSONResponse:
        unavailable = (
            not isinstance(exc, DBAPIError)
            or isinstance(exc, (OperationalError, InterfaceError))
            or exc.connection_invalidated
            or getattr(exc.orig, "sqlstate", None) in {"57P01", "57P02", "57P03"}
        )
        logger.error("Dependency operation failed; path=%s", request.url.path, exc_info=exc)
        return JSONResponse(
            status_code=503 if unavailable else 500,
            content={"detail": {
                "code": "SERVICE_UNAVAILABLE" if unavailable else "INTERNAL_SERVER_ERROR",
                "message": "服务暂时不可用，请稍后重试" if unavailable else "服务器内部错误",
            }},
        )

    @app.exception_handler(SessionIdCollisionError)
    async def handle_session_id_collision(
        request: Request, exc: SessionIdCollisionError
    ) -> JSONResponse:
        logger.error(
            "Could not create a unique login session ID after retries; path=%s",
            request.url.path,
            exc_info=(type(exc), exc, exc.__traceback__),
        )
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={
                "detail": {
                    "code": "SESSION_ID_COLLISION",
                    "message": "无法创建登录会话",
                }
            },
        )
