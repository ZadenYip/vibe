from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

import pytest

from v1.study.router import categories, next_midnight, overview

NOW = datetime(2026, 12, 31, 15, 30, tzinfo=UTC)
MIDNIGHT = datetime(2026, 12, 31, 16, tzinfo=UTC)


def test_rollover():
    assert next_midnight(NOW) == MIDNIGHT
    assert next_midnight(MIDNIGHT) == MIDNIGHT + timedelta(days=1)


@pytest.mark.parametrize("queue,minutes,expected", [
    (-1, -1, None), (0, 0, "newCount"), (1, 0, "dueCount"), (2, 0, "dueCount"),
    (1, 29, "earlyCount"), (1, 30, None), (2, 1, None), (1, -1, "dueCount"),
])
def test_categories(queue, minutes, expected):
    flags = categories(queue, NOW + timedelta(minutes=minutes), NOW, MIDNIGHT)
    assert [name for name, matches in flags.items() if matches] == ([expected] if expected else [])


@pytest.mark.anyio
async def test_read_only_student_scope():
    session = AsyncMock()
    session.execute.return_value = Mock()
    counts = dict(totalCount=5, dueCount=1, newCount=1, earlyCount=2)
    session.execute.return_value.mappings.return_value.one.return_value = counts
    result = await overview(SimpleNamespace(user_id=42), session)
    assert result.model_dump() == counts
    session.execute.assert_awaited_once()
    query = session.execute.await_args.args[0]
    assert query.is_select
    assert query.whereclause.left.name == "student_id"
    assert query.whereclause.right.value == 42
    session.commit.assert_not_awaited()
