from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from v1.classes.errors import ClassNotFoundError
from v1.reading_tasks.errors import (
    ReadingTaskAlreadyPublishedError, ReadingTaskIncompleteError, ReadingTaskNotFoundError,
)


def register_reading_task_errors(app: FastAPI) -> None:
    @app.exception_handler(ClassNotFoundError)
    @app.exception_handler(ReadingTaskNotFoundError)
    @app.exception_handler(ReadingTaskAlreadyPublishedError)
    @app.exception_handler(ReadingTaskIncompleteError)
    async def handle(_request: Request, error: Exception) -> JSONResponse:
        match error:
            case ClassNotFoundError():
                status, code, message = 404, "CLASS_NOT_FOUND", "班级不存在或不可访问"
            case ReadingTaskNotFoundError():
                status, code, message = 404, "READING_TASK_NOT_FOUND", "任务不存在或不可访问"
            case ReadingTaskAlreadyPublishedError():
                status, code, message = 409, "READING_TASK_ALREADY_PUBLISHED", "任务已发布，无法保存草稿"
            case ReadingTaskIncompleteError():
                labels = {"title": "标题", "content": "正文"}
                fields = "、".join(labels[field] for field in error.missing_fields)
                status, code, message = 400, "READING_TASK_INCOMPLETE", f"请补齐{fields}"
            case _:
                raise error
        return JSONResponse(status_code=status, content={"detail": {"code": code, "message": message}})
