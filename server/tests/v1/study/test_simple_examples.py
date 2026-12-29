import json
from unittest.mock import AsyncMock

import pytest

from v1.study import simple_examples as examples

ITEMS = [
    {"sentence": "My parents run a small hotel.", "translation": "我父母经营一家小旅馆。", "targetForm": "run"},
    {"sentence": "She runs a shop near our school.", "translation": "她在学校附近开店。", "targetForm": "runs"},
    {"sentence": "He ran a farm with his brother.", "translation": "他和哥哥一起经营农场。", "targetForm": "ran"},
]
VALID = json.dumps({"examples": ITEMS})


def test_accept_inflections_and_reject_dictionary_copy():
    batch = examples.Batch(examples=ITEMS)
    examples.validate_batch(batch, "run", [])
    with pytest.raises(ValueError):
        examples.validate_batch(batch, "run", ["MY PARENTS RUN A SMALL HOTEL!"])


@pytest.mark.parametrize("span", [None, "", "开店", "run", "经营一家小旅馆。", "我父母经营一家小旅馆"])
def test_unusable_translation_span_keeps_original_example(span):
    item = examples.Example(**ITEMS[0], targetTranslation=span)
    assert item.model_dump() == ITEMS[0]


def test_repeated_translation_span_is_ambiguous():
    item = examples.Example(**(ITEMS[0] | {"translation": "我父母经营酒店，也经营旅馆。"}), targetTranslation="经营")
    assert item.targetTranslation is None


@pytest.mark.parametrize("change", [
    {"sentence": "We run it."},
    {"sentence": "We run a shop and our friends run a farm."},
    {"sentence": "The runner owns a small hotel."},
    {"sentence": "We run a small shop. Come in!"},
    {"sentence": "We run a small shop near the big old hotel in the middle of our quiet town."},
    {"sentence": "We run a <b>small</b> hotel here."},
    {"targetForm": "runs"},
    {"translation": "English only"},
    {"extra": "bad"},
    ITEMS[1],
])
def test_reject_invalid_example(change):
    with pytest.raises(ValueError):
        examples.validate_batch(examples.Batch(examples=[ITEMS[0] | change, *ITEMS[1:]]), "run", [])


@pytest.mark.anyio
async def test_review_rejects_one_sentence_and_regenerates_once(monkeypatch):
    monkeypatch.setenv("EXAMPLES_REVIEW", "true")
    aligned = [item | {"targetTranslation": span} for item, span in zip(ITEMS, ["经营", "开", "经营"])]
    complete = AsyncMock(side_effect=[
        VALID, '{"accepted":[true,false,true]}', json.dumps({"examples": aligned}), '{"accepted":[true,true,true]}',
    ])
    monkeypatch.setattr(examples, "complete", complete)
    assert await examples.generate({"word": "run"}, []) == aligned
    assert complete.await_count == 4
    assert complete.await_args_list[1].args[1]["examples"] == ITEMS
    assert complete.await_args_list[3].args[1]["examples"] == aligned


@pytest.mark.anyio
async def test_disabled_review_still_checks_batch_size_and_format(monkeypatch):
    monkeypatch.setenv("EXAMPLES_REVIEW", "false")
    complete = AsyncMock(side_effect=['{"examples":[]}', 'invalid', VALID])
    monkeypatch.setattr(examples, "complete", complete)
    with pytest.raises(ValueError):
        await examples.generate({"word": "run"}, [])
    assert complete.await_count == 2
    assert await examples.generate({"word": "run"}, []) == ITEMS
    assert complete.await_count == 3
