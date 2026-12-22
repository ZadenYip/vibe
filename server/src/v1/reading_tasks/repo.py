from datetime import datetime

from sqlalchemy import and_, column, func, or_, table
from sqlmodel import col, select
from sqlmodel.ext.asyncio.session import AsyncSession

from v1.auth.models import User
from v1.classes.models import ClassMember
from v1.reading_tasks.models import Article, ReadingStat, ReadingTask
from v1.reading_tasks.schemas import StatsGroup, StatsSummary

PAGE_SIZE = 10
cards = table("learning_cards", column("student_id"), column("source_task_id"))


class ReadingTaskRepo:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def find_draft_for_update(
        self, *, class_id: int
    ) -> tuple[ReadingTask, Article] | None:
        return await self._find_for_update(
            col(ReadingTask.class_id) == class_id, col(ReadingTask.status) == "draft"
        )

    async def find_task_for_update(
        self, *, class_id: int, task_id: int
    ) -> tuple[ReadingTask, Article] | None:
        return await self._find_for_update(
            col(ReadingTask.class_id) == class_id, col(ReadingTask.id) == task_id
        )

    async def _find_for_update(self, *conditions) -> tuple[ReadingTask, Article] | None:
        result = await self._session.exec(
            select(ReadingTask, Article)
            .join(Article, col(ReadingTask.article_id) == col(Article.id))
            .where(*conditions)
            .with_for_update(of=ReadingTask)
        )
        return result.one_or_none()

    async def create_draft(
        self, *, class_id: int, teacher_id: int, now: datetime
    ) -> tuple[ReadingTask, Article]:
        article = Article(
            uploaded_by=teacher_id,
            uploaded_in_class_id=class_id,
            created_at=now,
            updated_at=now,
        )
        self._session.add(article)
        await self._session.flush()
        assert article.id is not None
        task = ReadingTask(
            class_id=class_id,
            article_id=article.id,
            created_by=teacher_id,
            created_at=now,
            updated_at=now,
        )
        self._session.add(task)
        await self._session.flush()
        return task, article

    async def get_published(self, *, class_id: int, task_id: int):
        return (await self._session.exec(
            select(ReadingTask, Article)
            .join(Article, col(ReadingTask.article_id) == col(Article.id))
            .where(
                col(ReadingTask.class_id) == class_id,
                col(ReadingTask.id) == task_id,
                col(ReadingTask.status) == "published",
            )
        )).one_or_none()

    async def list_published(
        self, *, class_id: int, student_id: int | None, page: int, query: str
    ):
        conditions = (
            col(ReadingTask.class_id) == class_id, col(ReadingTask.status) == "published"
        )
        if query:
            conditions += (col(ReadingTask.title).icontains(query, autoescape=True),)
        count = (await self._session.exec(
            select(func.count()).select_from(ReadingTask).where(*conditions)
        )).one()
        total_pages = (count + PAGE_SIZE - 1) // PAGE_SIZE
        if page > total_pages:
            return [], total_pages
        rows = await self._session.exec(
            select(ReadingTask, ReadingStat)
            .outerjoin(ReadingStat, and_(
                col(ReadingStat.task_id) == col(ReadingTask.id),
                col(ReadingStat.student_id) == student_id,
            ) if student_id is not None else col(ReadingStat.id).is_(None))
            .where(*conditions)
            .order_by(col(ReadingTask.published_at).desc(), col(ReadingTask.id).desc())
            .offset((page - 1) * PAGE_SIZE)
            .limit(PAGE_SIZE)
        )
        return rows.all(), total_pages

    async def count_class_senses(self, *, class_id: int, student_id: int) -> int:
        result = await self._session.exec(
            select(func.count()).select_from(cards)
            .join(ReadingTask, col(ReadingTask.id) == cards.c.source_task_id)
            .where(cards.c.student_id == student_id, col(ReadingTask.class_id) == class_id)
        )
        return result.one()

    async def list_student_stats(
        self, *, class_id: int, task_id: int, page: int, group: StatsGroup
    ):
        active = col(ClassMember.user_id).is_not(None)
        recorded = col(ReadingStat.id).is_not(None)
        roster = (
            select(User, ReadingStat, (~active).label("has_left"))
            .select_from(User)
            .outerjoin(ClassMember, and_(
                col(ClassMember.user_id) == col(User.id), col(ClassMember.class_id) == class_id
            ))
            .outerjoin(ReadingStat, and_(
                col(ReadingStat.student_id) == col(User.id), col(ReadingStat.task_id) == task_id
            ))
            .where(or_(active, recorded))
        )
        # 先汇总整个任务的在班数据，筛选和分页只影响下方名单。
        aggregate = roster.with_only_columns(
            func.count().filter(active).label("memberCount"),
            func.count().filter(active, recorded).label("recordedCount"),
            func.count().filter(~active).label("leftCount"),
            func.coalesce(func.sum(col(ReadingStat.reading_duration_seconds)).filter(active), 0)
            .label("readingDurationSeconds"),
            func.coalesce(func.sum(col(ReadingStat.lookup_count)).filter(active), 0).label("lookupCount"),
            func.coalesce(func.sum(col(ReadingStat.new_sense_count)).filter(active), 0).label("newSenseCount"),
        )
        totals = StatsSummary.model_validate((await self._session.exec(aggregate)).mappings().one())
        if group == "recorded":
            roster = roster.where(active, recorded)
            count = totals.recordedCount
        elif group == "unrecorded":
            roster = roster.where(active, ~recorded)
            count = totals.memberCount - totals.recordedCount
        elif group == "left":
            roster = roster.where(~active)
            count = totals.leftCount
        else:
            count = totals.memberCount + totals.leftCount
        total_pages = (count + PAGE_SIZE - 1) // PAGE_SIZE
        if page > total_pages:
            return [], total_pages, totals
        rows = await self._session.exec(
            roster.order_by("has_left", col(User.id))
            .offset((page - 1) * PAGE_SIZE)
            .limit(PAGE_SIZE)
        )
        return rows.all(), total_pages, totals
