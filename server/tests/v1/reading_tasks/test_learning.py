from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

import pytest
from fastapi import HTTPException
from sqlalchemy.exc import SQLAlchemyError

from v1.reading_tasks.learning import (
    ADD, COUNT_LOOKUP, LOOKUP, AddSense, Lookup, add_to_learning, group_entry, lookup_word, lemmatize,
)


@pytest.mark.parametrize("word,base", [
    ("running", "run"), ("happier", "happy"), ("children", "child"), ("run", "run"), ("qwref", "qwref"),
])
def test_enlangmemo_lemma(word, base):
    assert lemmatize(word) == base


def test_group_by_pose_id_even_when_labels_match():
    rows = [
        SimpleNamespace(spelling="bank", phonetic_bre=None, phonetic_ame="bæŋk",
                        pose_id=pose, part_of_speech=None, def_id=sense, def_src=None, def_tgt=None,
                        ex_src="example", ex_tgt=None)
        for pose, sense in [(1, 4), (1, 4), (1, 7), (2, 9)]
    ]
    entry = group_entry(rows)
    assert entry.phoneticSymbol.ame == "bæŋk"
    assert entry.phoneticSymbol.bre == ""
    assert len(entry.senses[0].definitions[0].examples) == 2
    assert [[d.defId for d in s.definitions] for s in entry.senses] == [[4, 7], [9]]


@pytest.mark.anyio
async def test_exact_hit_skips_lemmatization(monkeypatch):
    monkeypatch.setattr("v1.reading_tasks.learning.lemmatize", lambda _: pytest.fail("unexpected fallback"))
    session = AsyncMock()
    session.execute.return_value = Mock()
    session.execute.return_value.all.return_value = [SimpleNamespace(
        spelling="running", pose_id=None, phonetic_bre=None, phonetic_ame=None,
    )]
    entry = await lookup_word(1, 2, Lookup(word="running"), SimpleNamespace(user_id=3), AsyncMock(), session)
    assert entry.word == "running"
    assert session.execute.await_count == 2


@pytest.mark.anyio
async def test_miss_counts_once_including_fallback():
    session = AsyncMock()
    session.execute.return_value = Mock()
    session.execute.return_value.all.return_value = []
    assert await lookup_word(1, 2, Lookup(word="running"), SimpleNamespace(user_id=3),
                             AsyncMock(), session) is None
    assert session.execute.await_count == 3
    assert session.execute.await_args_list[0].args == (LOOKUP, {"word": "running"})
    assert session.execute.await_args_list[1].args == (LOOKUP, {"word": "run"})
    session.execute.assert_awaited_with(COUNT_LOOKUP, {"student": 3, "task": 2})
    session.commit.assert_awaited_once()


@pytest.mark.anyio
async def test_failed_lookup_is_not_counted():
    session = AsyncMock()
    session.execute.side_effect = SQLAlchemyError()
    with pytest.raises(HTTPException) as error:
        await lookup_word(1, 2, Lookup(word="bank"), SimpleNamespace(user_id=3), AsyncMock(), session)
    assert error.value.status_code == 503
    session.execute.assert_awaited_once()
    session.commit.assert_not_awaited()


@pytest.mark.anyio
async def test_add_uses_authorized_task_article():
    service, session = AsyncMock(), AsyncMock()
    service.published.return_value = (SimpleNamespace(article_id=4), None)
    session.execute.return_value = Mock()
    session.execute.return_value.one.return_value = (True, False)
    user = SimpleNamespace(user_id=3)
    background = Mock()
    response = await add_to_learning(1, 2, AddSense(defId=5), user, service, session, Mock(), background)
    background.add_task.assert_not_called()
    service.published.assert_awaited_once_with(1, 2, user)
    session.execute.assert_awaited_once_with(ADD, {"student": 3, "task": 2, "article": 4, "sense": 5})
    assert response.status_code == 204
    session.commit.assert_awaited_once()
