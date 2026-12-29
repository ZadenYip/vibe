from contextlib import nullcontext
from datetime import UTC, datetime
from unittest.mock import AsyncMock, Mock

import pytest
from pydantic import ValidationError

from v1.reading_tasks.models import Article, ReadingTask
from v1.reading_tasks.schemas import DraftSave, PublishedTaskPatch
from v1.reading_tasks.services.teacher import TeacherReadingTaskSvc


def test_blank_draft_is_allowed() -> None:
    draft = DraftSave(title="", content="", requirements=" \n　")
    assert draft.requirements is None


@pytest.mark.parametrize("field", ["title", "content"])
def test_published_text_cannot_be_cleared(field: str) -> None:
    with pytest.raises(ValidationError) as exc:
        PublishedTaskPatch.model_validate({field: " \n　"})
    assert exc.value.errors()[0]["loc"] == (field,)


def test_clear_requirements_without_overwriting_article() -> None:
    patch = PublishedTaskPatch(requirements="  ")
    assert patch.model_dump(exclude_unset=True) == {"requirements": None}


@pytest.mark.anyio
async def test_clear_requirements_preserves_published_article() -> None:
    published = datetime(2026, 1, 1, tzinfo=UTC)
    task = ReadingTask(
        id=2, class_id=1, status="published", title="原标题", requirements="原要求",
        created_at=published, updated_at=published, published_at=published,
    )
    article = Article(content="第一段\n第二段", updated_at=published)
    repo = Mock(find_task_for_update=AsyncMock(return_value=(task, article)))
    classes = Mock(lock_owned_active_class=AsyncMock(return_value=True))
    classes.transaction.return_value = nullcontext()

    result = await TeacherReadingTaskSvc(repo, classes).update_published(
        class_id=1, task_id=2, teacher_id=3, patch=PublishedTaskPatch(requirements="  ")
    )

    assert task.requirements is result.requirements is None
    assert result.title == "原标题"
    assert result.content == "第一段\n第二段"
    assert article.updated_at == result.publishTime == published


@pytest.mark.parametrize(("field", "limit"), [("title", 50), ("content", 5000)])
def test_published_text_length(field: str, limit: int) -> None:
    PublishedTaskPatch.model_validate({field: "字" * limit})
    with pytest.raises(ValidationError) as exc:
        PublishedTaskPatch.model_validate({field: "字" * (limit + 1)})
    assert exc.value.errors()[0]["type"] == "string_too_long"
