from datetime import UTC, datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, Field, field_serializer, field_validator

from v1.reading_tasks.models import Article, ReadingTask, TaskStatus

Title = Annotated[str, Field(max_length=50)]
ArticleContent = Annotated[str, Field(max_length=5000)]


def require_text(value: str) -> str:
    if not value.strip():
        raise ValueError("必须包含非空白字符")
    return value


class DraftSave(BaseModel):
    title: Title
    requirements: str | None
    content: ArticleContent

    @field_validator("requirements")
    @classmethod
    def normalize_requirements(cls, value: str | None) -> str | None:
        return value if value and value.strip() else None


class PublishedTaskPatch(DraftSave):
    title: Annotated[Title, AfterValidator(require_text)] = ""
    requirements: str | None = None
    content: Annotated[ArticleContent, AfterValidator(require_text)] = ""


def utc_timestamp(value: datetime) -> str:
    return value.astimezone(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")


class TaskWriteRead(BaseModel):
    name: str
    status: TaskStatus
    title: str
    requirements: str | None
    content: str
    createTime: datetime
    updateTime: datetime
    publishTime: datetime | None

    @field_serializer("createTime", "updateTime", "publishTime")
    def serialize_time(self, value: datetime | None) -> str | None:
        if value is None:
            return None
        return utc_timestamp(value)

    @classmethod
    def from_records(cls, task: ReadingTask, article: Article) -> "TaskWriteRead":
        return cls(
            name=f"classes/{task.class_id}/readingTasks/{task.id}",
            status=task.status,
            title=task.title,
            requirements=task.requirements,
            content=article.content,
            createTime=task.created_at,
            updateTime=task.updated_at,
            publishTime=task.published_at,
        )


class PublishedTaskSummary(BaseModel):
    name: str
    title: str
    publishTime: str


class ReadingCounts(BaseModel):
    readingDurationSeconds: int = 0
    lookupCount: int = 0
    newSenseCount: int = 0


class StudentTaskSummary(PublishedTaskSummary):
    myStats: ReadingCounts


class PublishedTaskDetail(PublishedTaskSummary):
    requirements: str | None


class FullTaskDetail(PublishedTaskDetail):
    content: str


class Page(BaseModel):
    page: int
    totalPages: int


class TaskPage(Page):
    readingTasks: list[StudentTaskSummary | PublishedTaskSummary]
    myClassNewSenseCount: int | None = Field(default=None, ge=0)


class StudentStats(ReadingCounts):
    studentId: int
    nickname: str
    hasLeftClass: bool


StatsGroup = Literal["all", "recorded", "unrecorded", "left"]


class StatsSummary(ReadingCounts):
    memberCount: int
    recordedCount: int
    leftCount: int


class StatsPage(Page):
    summary: StatsSummary
    studentStats: list[StudentStats]
