from types import SimpleNamespace
from unittest.mock import AsyncMock
from uuid import uuid4

import pytest
from fastapi import HTTPException
from sqlalchemy.exc import SQLAlchemyError

from v1.reading_tasks.errors import ReadingTaskNotFoundError
from v1.reading_tasks.timing import ReadingWindow, enter, heartbeat

pytestmark = pytest.mark.anyio


@pytest.fixture
def window():
    return ReadingWindow(windowId=uuid4())


async def test_enter_requires_access_before_taking_over(window):
    redis = AsyncMock()
    service = AsyncMock()
    service.detail.side_effect = ReadingTaskNotFoundError
    with pytest.raises(ReadingTaskNotFoundError):
        await enter(1, 2, window, SimpleNamespace(user_id=3), service, redis)
    redis.eval.assert_not_awaited()


@pytest.mark.parametrize("result,status", [(-1, 410), (-2, 409)])
async def test_invalid_window_never_updates_stats(window, result, status):
    redis, session = AsyncMock(), AsyncMock()
    redis.eval.return_value = result
    with pytest.raises(HTTPException) as caught:
        await heartbeat(1, 2, window, SimpleNamespace(user_id=3), session, redis)
    assert caught.value.status_code == status
    session.execute.assert_not_awaited()


@pytest.mark.parametrize("seconds", [0, 1, 30, 60])
async def test_only_positive_intervals_are_written(window, seconds):
    redis, session = AsyncMock(), AsyncMock()
    redis.eval.return_value = seconds
    response = await heartbeat(1, 2, window, SimpleNamespace(user_id=3), session, redis)
    assert response.status_code == 204
    assert session.execute.await_count == int(seconds > 0)
    assert session.commit.await_count == int(seconds > 0)


async def test_failed_commit_does_not_replay_interval(window):
    redis, session = AsyncMock(), AsyncMock()
    redis.eval.return_value = 30
    session.commit.side_effect = SQLAlchemyError()
    with pytest.raises(HTTPException) as caught:
        await heartbeat(1, 2, window, SimpleNamespace(user_id=3), session, redis)
    assert caught.value.status_code == 503
    redis.eval.assert_awaited_once()
    session.execute.assert_awaited_once()
    session.commit.assert_awaited_once()
