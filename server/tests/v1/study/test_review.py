from datetime import UTC, datetime
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

import pytest
from sqlalchemy.exc import SQLAlchemyError
from fastapi import HTTPException

from v1.study.router import Draw, Review, draw, review
from v1.study.schedule import schedule


@pytest.mark.parametrize("rating", [1, 2, 3, 4])
def test_first_rating_and_reload(rating):
    now = datetime(2026, 12, 13, tzinfo=UTC)
    card = SimpleNamespace(id=7, state=0)
    result = schedule(card, rating, now)
    assert result["due"] > now
    assert result["queue"] == (2 if rating == 4 else 1)
    assert result["stability"] > 0
    card = SimpleNamespace(id=7, last_review=now, learning_steps=result["step"], **result)
    again = schedule(card, 1, result["due"])
    assert again["lapse"] == int(rating == 4)
    assert again["queue"] == 1


@pytest.mark.anyio
async def test_draw_without_examples():
    session = AsyncMock()
    session.scalar.return_value = None
    session.execute.return_value = Mock()
    session.execute.return_value.all.return_value = [SimpleNamespace(
        id=7, sense_id=10, target_word="test", phonetic_bre=None, phonetic_ame=None,
        part_of_speech=None, def_src=None, def_tgt="测试", ex_src=None, ex_tgt=None,
    )]
    result = await draw(Draw(mode="early"), SimpleNamespace(user_id=2), session)
    assert result["card"]["content"]["contexts"] == []
    assert result["card"]["content"]["generatedExamples"] == []
    assert result["card"]["senseId"] == 10
    assert session.execute.await_args.args[1]["early"]
    session.commit.assert_not_awaited()


@pytest.mark.anyio
@pytest.mark.parametrize("owned", [True, False])
async def test_review_ownership(owned):
    session = AsyncMock()
    session.execute.return_value = Mock()
    session.execute.return_value.one_or_none.return_value = SimpleNamespace(id=7, state=0) if owned else None
    body = Review(cardId=7, rating=3, durationMs=1234)
    user = SimpleNamespace(user_id=2)
    if owned:
        response = await review(body, user, session)
        assert response.status_code == 204
        assert session.execute.await_args.args[1]["duration"] == 1234
        session.commit.assert_awaited_once()
    else:
        with pytest.raises(HTTPException) as exc:
            await review(body, user, session)
        assert exc.value.status_code == 404
        assert exc.value.detail["code"] == "LEARNING_CARD_NOT_FOUND"
        session.commit.assert_not_awaited()


@pytest.mark.anyio
@pytest.mark.parametrize("mode", ["normal", "early"])
async def test_empty_draw_is_read_only(mode):
    session = AsyncMock()
    session.execute.return_value = Mock()
    session.execute.return_value.all.return_value = []
    result = await draw(Draw(mode=mode), SimpleNamespace(user_id=2), session)
    assert result == {"card": None}
    session.execute.assert_awaited_once()
    params = session.execute.await_args.args[1]
    assert params["student"] == 2
    assert params["early"] == (mode == "early")
    session.commit.assert_not_awaited()


@pytest.mark.anyio
@pytest.mark.parametrize("failure", ["write", "commit"])
async def test_rating_failure_is_not_retried(failure):
    session = AsyncMock()
    selected = Mock()
    selected.one_or_none.return_value = SimpleNamespace(id=7, state=0)
    error = SQLAlchemyError(failure)
    session.execute.side_effect = [selected, error if failure == "write" else Mock()]
    if failure == "commit":
        session.commit.side_effect = error
    body = Review(cardId=7, rating=3, durationMs=1000)
    with pytest.raises(SQLAlchemyError) as caught:
        await review(body, SimpleNamespace(user_id=2), session)
    assert caught.value is error
    assert session.execute.await_count == 2
    assert session.commit.await_count == (1 if failure == "commit" else 0)
