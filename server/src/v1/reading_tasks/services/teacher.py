from contextlib import asynccontextmanager
from datetime import UTC, datetime

from v1.classes.errors import ClassNotFoundError
from v1.classes.repo import ClassRepo
from v1.reading_tasks.errors import (
    ReadingTaskAlreadyPublishedError,
    ReadingTaskIncompleteError,
    ReadingTaskNotFoundError,
)
from v1.reading_tasks.repo import ReadingTaskRepo
from v1.reading_tasks.schemas import DraftSave, PublishedTaskPatch, TaskWriteRead


def now_at_millisecond_precision() -> datetime:
    now = datetime.now(UTC)
    return now.replace(microsecond=now.microsecond // 1000 * 1000)


class TeacherReadingTaskSvc:
    def __init__(self, repo: ReadingTaskRepo, classes: ClassRepo) -> None:
        self._repo = repo
        self._classes = classes

    @asynccontextmanager
    async def _class_write(self, *, class_id: int, teacher_id: int):
        async with self._classes.transaction():
            if not await self._classes.lock_owned_active_class(
                class_id=class_id, teacher_id=teacher_id
            ):
                raise ClassNotFoundError
            yield

    async def get_or_create_draft(self, *, class_id: int, teacher_id: int) -> TaskWriteRead:
        async with self._class_write(class_id=class_id, teacher_id=teacher_id):
            records = await self._repo.find_draft_for_update(class_id=class_id)
            if records is None:
                records = await self._repo.create_draft(
                    class_id=class_id, teacher_id=teacher_id, now=now_at_millisecond_precision()
                )
            return TaskWriteRead.from_records(*records)

    async def _task_for_update(self, *, class_id: int, task_id: int):
        records = await self._repo.find_task_for_update(class_id=class_id, task_id=task_id)
        if records is None:
            raise ReadingTaskNotFoundError
        return records

    async def save_draft(
        self, *, class_id: int, task_id: int, teacher_id: int, draft: DraftSave
    ) -> TaskWriteRead:
        async with self._class_write(class_id=class_id, teacher_id=teacher_id):
            task, article = await self._task_for_update(class_id=class_id, task_id=task_id)
            if task.status == "published":
                raise ReadingTaskAlreadyPublishedError
            now = now_at_millisecond_precision()
            task.title = draft.title
            task.requirements = draft.requirements
            task.updated_at = now
            if article.content != draft.content:
                article.content = draft.content
                article.updated_at = now
            return TaskWriteRead.from_records(task, article)

    async def publish(self, *, class_id: int, task_id: int, teacher_id: int) -> TaskWriteRead:
        async with self._class_write(class_id=class_id, teacher_id=teacher_id):
            task, article = await self._task_for_update(class_id=class_id, task_id=task_id)
            if task.status == "draft":
                missing = [
                    field
                    for field, value in (("title", task.title), ("content", article.content))
                    if not value.strip()
                ]
                if missing:
                    raise ReadingTaskIncompleteError(missing)
                task.status = "published"
                task.published_by = teacher_id
                task.published_at = now_at_millisecond_precision()
            return TaskWriteRead.from_records(task, article)

    async def update_published(
        self, *, class_id: int, task_id: int, teacher_id: int, patch: PublishedTaskPatch
    ) -> TaskWriteRead:
        async with self._class_write(class_id=class_id, teacher_id=teacher_id):
            task, article = await self._task_for_update(class_id=class_id, task_id=task_id)
            if task.status != "published":
                raise ReadingTaskNotFoundError
            fields = patch.model_fields_set
            if fields:
                now = now_at_millisecond_precision()
                task.updated_at = now
                if "title" in fields:
                    task.title = patch.title
                if "requirements" in fields:
                    task.requirements = patch.requirements
                if "content" in fields:
                    article.content = patch.content
                    article.updated_at = now
            return TaskWriteRead.from_records(task, article)
