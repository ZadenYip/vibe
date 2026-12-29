from fastapi import HTTPException

from v1.auth.roles import Role
from v1.auth.session import UserSession
from v1.classes.errors import ClassNotFoundError
from v1.classes.repo import ClassRepo
from v1.reading_tasks.errors import ReadingTaskNotFoundError
from v1.reading_tasks.models import ReadingStat, ReadingTask
from v1.reading_tasks.repo import ReadingTaskRepo
from v1.reading_tasks.schemas import (
    FullTaskDetail, PublishedTaskDetail, PublishedTaskSummary, ReadingCounts,
    StatsGroup, StatsPage, StudentStats, StudentTaskSummary, TaskPage, utc_timestamp,
)


def counts(stat: ReadingStat | None) -> ReadingCounts:
    return ReadingCounts(
        readingDurationSeconds=stat.reading_duration_seconds if stat else 0,
        lookupCount=stat.lookup_count if stat else 0,
        newSenseCount=stat.new_sense_count if stat else 0,
    )


def summary(task: ReadingTask) -> PublishedTaskSummary:
    assert task.published_at is not None
    return PublishedTaskSummary(
        name=f"classes/{task.class_id}/readingTasks/{task.id}",
        title=task.title,
        publishTime=utc_timestamp(task.published_at),
    )


class ReadingTaskQuerySvc:
    def __init__(self, repo: ReadingTaskRepo, classes: ClassRepo) -> None:
        self._repo = repo
        self._classes = classes

    async def _require_access(self, class_id: int, user: UserSession) -> None:
        match user.role:
            case Role.TEACHER:
                classroom = await self._classes.get_active_class(class_id=class_id)
                allowed = classroom is not None and classroom.teacher_id == user.user_id
            case Role.STUDENT:
                allowed = await self._classes.is_class_active(class_id=class_id)
                allowed = allowed and await self._classes.is_member(
                    class_id=class_id, student_id=user.user_id
                )
            case _:
                raise HTTPException(403, detail={"code": "FORBIDDEN", "message": "无权访问任务"})
        if not allowed:
            raise ClassNotFoundError

    async def list_tasks(
        self, *, class_id: int, user: UserSession, page: int, query: str
    ) -> TaskPage:
        await self._require_access(class_id, user)
        student_id = user.user_id if user.role == Role.STUDENT else None
        rows, total_pages = await self._repo.list_published(
            class_id=class_id, student_id=student_id, page=page, query=query
        )
        items = []
        for task, stat in rows:
            item = summary(task)
            if student_id is not None:
                item = StudentTaskSummary(**item.model_dump(), myStats=counts(stat))
            items.append(item)
        class_count = None
        if student_id is not None:
            class_count = await self._repo.count_class_senses(
                class_id=class_id, student_id=student_id
            )
        return TaskPage(
            readingTasks=items, page=page, totalPages=total_pages, myClassNewSenseCount=class_count
        )

    async def published(self, class_id: int, task_id: int, user: UserSession):
        try:
            await self._require_access(class_id, user)
        except ClassNotFoundError as exc:
            if user.role == Role.STUDENT:
                raise ReadingTaskNotFoundError from exc
            raise
        records = await self._repo.get_published(class_id=class_id, task_id=task_id)
        if records is None:
            raise ReadingTaskNotFoundError
        return records

    async def detail(self, *, class_id: int, task_id: int, user: UserSession, full: bool):
        task, article = await self.published(class_id, task_id, user)
        fields = summary(task).model_dump()
        if full:
            return FullTaskDetail(**fields, requirements=task.requirements, content=article.content)
        return PublishedTaskDetail(**fields, requirements=task.requirements)

    async def stats(
        self, *, class_id: int, task_id: int, user: UserSession, page: int, group: StatsGroup
    ) -> StatsPage:
        await self.published(class_id, task_id, user)
        rows, total_pages, totals = await self._repo.list_student_stats(
            class_id=class_id, task_id=task_id, page=page, group=group
        )
        return StatsPage(
            summary=totals,
            page=page,
            totalPages=total_pages,
            studentStats=[
                StudentStats(
                    studentId=student.id,
                    nickname=student.nickname,
                    hasLeftClass=has_left,
                    **counts(stat).model_dump(),
                )
                for student, stat, has_left in rows
            ],
        )
