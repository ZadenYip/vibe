from datetime import datetime
from typing import ClassVar, Literal

from sqlalchemy import BigInteger, Text
from sqlalchemy.dialects.postgresql import TIMESTAMP
from sqlmodel import Field, SQLModel

TaskStatus = Literal["draft", "published"]


class Article(SQLModel, table=True):
    __tablename__: ClassVar[str] = "articles"

    id: int | None = Field(default=None, primary_key=True, sa_type=BigInteger)
    content: str = Field(default="", sa_type=Text)
    uploaded_by: int = Field(foreign_key="users.id", sa_type=BigInteger)
    uploaded_in_class_id: int = Field(foreign_key="classes.id", sa_type=BigInteger)
    created_at: datetime = Field(sa_type=TIMESTAMP(timezone=True, precision=3))
    updated_at: datetime = Field(sa_type=TIMESTAMP(timezone=True, precision=3))


class ReadingTask(SQLModel, table=True):
    __tablename__: ClassVar[str] = "reading_tasks"

    id: int | None = Field(default=None, primary_key=True, sa_type=BigInteger)
    class_id: int = Field(foreign_key="classes.id", sa_type=BigInteger)
    article_id: int = Field(foreign_key="articles.id", sa_type=BigInteger)
    created_by: int = Field(foreign_key="users.id", sa_type=BigInteger)
    status: TaskStatus = Field(default="draft", sa_type=Text)
    published_by: int | None = Field(default=None, foreign_key="users.id", sa_type=BigInteger)
    published_at: datetime | None = Field(
        default=None, sa_type=TIMESTAMP(timezone=True, precision=3)
    )
    title: str = Field(default="", max_length=50)
    requirements: str | None = Field(default=None, sa_type=Text)
    created_at: datetime = Field(sa_type=TIMESTAMP(timezone=True, precision=3))
    updated_at: datetime = Field(sa_type=TIMESTAMP(timezone=True, precision=3))


class ReadingStat(SQLModel, table=True):
    __tablename__: ClassVar[str] = "reading_stats"

    id: int | None = Field(default=None, primary_key=True, sa_type=BigInteger)
    student_id: int = Field(foreign_key="users.id", sa_type=BigInteger)
    task_id: int = Field(foreign_key="reading_tasks.id", sa_type=BigInteger)
    reading_duration_seconds: int = Field(default=0, sa_type=BigInteger)
    lookup_count: int = 0
    new_sense_count: int = 0
    created_at: datetime = Field(sa_type=TIMESTAMP(timezone=True, precision=3))
    updated_at: datetime = Field(sa_type=TIMESTAMP(timezone=True, precision=3))
