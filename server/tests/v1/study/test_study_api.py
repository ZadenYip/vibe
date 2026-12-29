import json
from datetime import UTC, datetime
from pathlib import Path
from unittest.mock import AsyncMock
from uuid import uuid4

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from v1.auth.roles import Role
from v1.auth.session import SESSION_COOKIE_NAME, UserSession
from v1.study import router, simple_examples

pytestmark = pytest.mark.anyio


@pytest.fixture
async def student(backend):
    response = await backend.client.post(
        "/v1/auth/register",
        json={"log_id": "reviewer", "password": "password123", "role": 1},
    )
    assert response.status_code == 200, response.text
    async with backend.engine.begin() as db:
        for sql in (
            "INSERT INTO users(id,login_id,nickname,role,password_hash) VALUES (1,'teacher','T',2,'unused')",
            "INSERT INTO classes(id,owner,name) VALUES (1,1,'Reading')",
            "INSERT INTO articles(id,uploaded_by,uploaded_in_class_id,content) VALUES (1,1,1,'Read')",
            """INSERT INTO reading_tasks(id,class_id,article_id,created_by,status,published_by,published_at,title)
               VALUES (1,1,1,1,'published',1,now(),'Reading')""",
            "INSERT INTO words(word_id,spelling,entry_version,created_at,updated_at) VALUES (1,'read',1,0,0)",
            """INSERT INTO word_poses(pose_id,word_id,part_of_speech,created_at,updated_at)
               VALUES (1,1,'verb',0,0)""",
            """INSERT INTO definitions(def_id,word_pos_id,def_src,def_tgt,created_at,updated_at)
               VALUES (1,1,'interpret','解读',0,0),(2,1,'study','攻读',0,0)""",
            """INSERT INTO examples(exp_id,def_id,ex_src,ex_tgt,created_at,updated_at)
               VALUES (1,1,'Read the signs.','解读迹象。',0,0),
                      (2,2,'I read law.','我攻读法律。',0,0)""",
        ):
            await db.execute(text(sql))
        await db.execute(
            text("INSERT INTO class_members(class_id,user_id) VALUES (1,:student)"),
            {"student": response.json()["id"]},
        )
    return response.json()["id"]


ADD = "/v1/classes/1/readingTasks/1:addToLearning"
STATISTICS = "/v1/study/statistics"
GENERATE = "/v1/study:generateExamples"
LEGACY_EXAMPLES = [
    {"sentence": "I read law at a small college.", "targetForm": "read", "translation": "我在一所小学院攻读法律。"},
    {"sentence": "She reads history at the local university.", "targetForm": "reads",
     "translation": "她在当地大学读历史。", "targetTranslation": "读"},
    {"sentence": "My brother went abroad to read English.", "targetForm": "read", "translation": "我哥哥出国攻读英语。"},
]
EXAMPLES = LEGACY_EXAMPLES[:1]


@pytest.fixture
def provider(backend, monkeypatch):
    for name in ("OPENAI_MODEL", "OPENAI_BASE_URL", "OPENAI_API_KEY"):
        monkeypatch.setenv(name, "simulation")
    complete = AsyncMock(side_effect=[
        json.dumps({"examples": EXAMPLES}), '{"accepted":true}',
    ])
    monkeypatch.setattr(simple_examples, "complete", complete)
    return complete


async def current_card(client):
    result = await client.post("/v1/study:draw")
    return result.json()["card"]


async def test_single_example_shared_until_personal_regeneration(backend, student, provider):
    client = backend.client
    for _ in range(2):
        assert (await client.post(ADD, json={"defId": 2})).status_code == 204
    assert provider.await_count == 2
    assert provider.await_args_list[0].args[1] == {
        "word": "read", "partOfSpeech": "verb", "sourceDefinition": "study", "targetDefinition": "攻读",
        "referenceExamples": ["I read law."], "previousExamples": [],
    }
    card = await current_card(client)
    assert card["content"]["generatedExamples"] == EXAMPLES
    assert card["content"]["contexts"][0]["text"] == "I read law."
    request = {"cardId": card["cardId"]}
    cached = await client.post(GENERATE, json=request)
    assert cached.json()["generatedExamples"] == EXAMPLES and provider.await_count == 2
    assert (await client.post("/v1/study:review", json=request | {"rating": 1, "durationMs": 900})).status_code == 204
    assert (await current_card(client))["content"]["generatedExamples"] == EXAMPLES

    personal = [LEGACY_EXAMPLES[1]]
    provider.side_effect = [json.dumps({"examples": personal}), '{"accepted":true}']
    refreshed = await client.post(GENERATE, json=request | {"regenerate": True})
    assert refreshed.json()["generatedExamples"] == personal
    assert (await current_card(client))["content"]["generatedExamples"] == personal
    assert provider.await_args_list[2].args[1]["previousExamples"] == [EXAMPLES[0]["sentence"]]
    client.cookies.clear()
    assert (await client.post(GENERATE, json=request)).status_code == 401
    other = await client.post("/v1/auth/register", json={"log_id": "other", "password": "password123", "role": 1})
    async with backend.engine.begin() as db:
        await db.execute(text("INSERT INTO class_members(class_id,user_id) VALUES (1,:student)"),
                         {"student": other.json()["id"]})
    assert (await client.post(GENERATE, json=request)).status_code == 404
    assert (await client.post(ADD, json={"defId": 2})).status_code == 204
    assert (await current_card(client))["content"]["generatedExamples"] == EXAMPLES
    assert provider.await_count == 4


async def test_single_example_migration_keeps_legacy_rows_and_enforces_new_writes(backend, student, provider):
    migration = Path(__file__).resolve().parents[4] / "docker/pg/migrations/004_single_example.sql"
    insert = text("INSERT INTO generated_examples(def_id, examples) VALUES (:id, CAST(:data AS jsonb))")
    async with backend.engine.connect() as db:
        await db.execution_options(isolation_level="AUTOCOMMIT", no_parameters=True)
        await db.exec_driver_sql("""
            ALTER TABLE generated_examples DROP CONSTRAINT ck_generated_examples_single,
            ADD CONSTRAINT generated_examples_examples_check
            CHECK (jsonb_typeof(examples) = 'array' AND jsonb_array_length(examples) = 3)
        """)
        await db.execute(insert, {"id": 2, "data": json.dumps(LEGACY_EXAMPLES)})
        await db.exec_driver_sql(migration.read_text(encoding="utf-8"))
        assert await db.scalar(text("SELECT examples FROM generated_examples")) == LEGACY_EXAMPLES
        for invalid in [[], LEGACY_EXAMPLES[:2], LEGACY_EXAMPLES]:
            with pytest.raises(IntegrityError, match="ck_generated_examples_single"):
                await db.execute(insert, {"id": 1, "data": json.dumps(invalid)})
        await db.execute(insert, {"id": 1, "data": json.dumps(EXAMPLES)})

    client = backend.client
    assert (await client.post(ADD, json={"defId": 2})).status_code == 204
    card = await current_card(client)
    assert card["content"]["generatedExamples"] == EXAMPLES
    req = {"cardId": card["cardId"]}
    result = await client.post(GENERATE, json=req)
    assert result.json()["generatedExamples"] == EXAMPLES
    assert not provider.await_count
    provider.side_effect = [json.dumps({"examples": LEGACY_EXAMPLES}), json.dumps({"examples": LEGACY_EXAMPLES})]
    assert (await client.post(GENERATE, json=req | {"regenerate": True})).status_code == 503
    assert (await current_card(client))["content"]["generatedExamples"] == EXAMPLES
    replacement = [{"sentence": "I plan to read maths at university.", "targetForm": "read", "translation": "我打算在大学读数学。"}]
    provider.side_effect = [json.dumps({"examples": replacement}), '{"accepted":true}']
    refreshed = await client.post(GENERATE, json=req | {"regenerate": True})
    assert refreshed.json()["generatedExamples"] == replacement
    async with backend.engine.connect() as db:
        assert await db.scalar(text("SELECT examples FROM generated_examples WHERE card_id IS NULL AND def_id=2")) == LEGACY_EXAMPLES
        assert await db.scalar(text("SELECT examples FROM generated_examples WHERE card_id IS NOT NULL")) == replacement


async def test_regeneration_timeout_then_retry_preserves_progress(backend, student, provider):
    client = backend.client
    assert (await client.post(ADD, json={"defId": 2})).status_code == 204
    card_id = (await current_card(client))["cardId"]
    review = await client.post("/v1/study:review", json={"cardId": card_id, "rating": 3, "durationMs": 900})
    assert review.status_code == 204
    history = f"/v1/study/cards/{card_id}/reviewHistory"
    before = (await client.get(history)).json()
    assert before["reviewCount"] == 1 and before["dueTime"]
    assert before["recentReviews"][0]["rating"] == 3

    async def snapshot():
        async with backend.engine.connect() as db:
            card = (await db.execute(text("SELECT * FROM learning_cards WHERE student_id=:student"),
                                     {"student": student})).one()
            logs = (await db.execute(text("SELECT * FROM review_logs WHERE card_id=:id"),
                                     {"id": card_id})).one()
            return card, logs

    original = await snapshot()
    request = {"cardId": card_id, "regenerate": True}
    personal = [
        {"sentence": "My aunt went to London to read art.", "targetForm": "read", "translation": "我姑姑去伦敦攻读艺术。"},
    ]
    accepted = '{"accepted":true}'
    provider.side_effect = [json.dumps({"examples": personal}), accepted]
    assert (await client.post(GENERATE, json=request)).status_code == 200
    replacement = [
        {"sentence": "I plan to read maths at university.", "targetForm": "read", "translation": "我打算在大学读数学。"},
    ]
    provider.side_effect = [TimeoutError("private details"), json.dumps({"examples": replacement}), accepted]
    for status, expected in [(503, personal), (200, replacement)]:
        result = await client.post(GENERATE, json=request)
        assert result.status_code == status, result.text
        if status == 503:
            assert result.json()["detail"]["code"] == "EXAMPLES_UNAVAILABLE"
            assert "private details" not in result.text
        else:
            assert result.json()["generatedExamples"] == expected
        # Read back the saved example even if the reviewed card isn't due today.
        cached = await client.post(GENERATE, json={"cardId": card_id})
        assert cached.json()["generatedExamples"] == expected
        assert (await client.get(history)).json() == before
        assert await snapshot() == original


async def test_background_failure_and_limits_keep_card_reviewable(backend, student, provider):
    client = backend.client
    provider.side_effect = ["{}", "{}"]
    assert (await client.post(ADD, json={"defId": 2})).status_code == 204
    card = await current_card(client)
    assert card["content"]["generatedExamples"] == []
    assert card["content"]["contexts"][0]["text"] == "I read law."
    request = {"cardId": card["cardId"]}
    assert (await client.post(GENERATE, json=request | {"defId": 1})).status_code == 422
    async with backend.redis.lock("examples:sense:2", timeout=30):
        assert (await client.post(GENERATE, json=request)).status_code == 409
    await backend.redis.set(f"examples:limit:{student}", 10)
    assert (await client.post(GENERATE, json=request)).status_code == 429
    assert provider.await_count == 2
    assert (await client.post("/v1/study:review", json=request | {"rating": 3, "durationMs": 1})).status_code == 204


async def test_old_card_can_generate_without_touching_schedule_or_other_senses(backend, student, provider, monkeypatch):
    client = backend.client
    with monkeypatch.context() as local:
        local.delenv("OPENAI_MODEL")
        assert (await client.post(ADD, json={"defId": 2})).status_code == 204
        assert (await client.post(ADD, json={"defId": 1})).status_code == 204
    assert not provider.await_count
    card = await current_card(client)
    assert card["content"]["canGenerate"]
    assert card["content"]["generatedExamples"] == []
    generated = await client.post(GENERATE, json={"cardId": card["cardId"]})
    assert generated.json()["generatedExamples"] == EXAMPLES
    async with backend.engine.begin() as db:
        assert await db.scalar(text("SELECT sum(repetitions) FROM learning_cards")) == 0
        assert await db.scalar(text("SELECT count(*) FROM review_logs")) == 0
        await db.execute(text("UPDATE learning_cards SET queue = -1 WHERE sense_id = 2"))
    other = await current_card(client)
    assert other["senseId"] == 1 and other["content"]["generatedExamples"] == []
    assert (await client.post(GENERATE, json={"cardId": card["cardId"]})).status_code == 404


async def test_missing_example_table_surfaces_database_error(backend, student, provider):
    client = backend.client
    assert (await client.post(ADD, json={"defId": 2})).status_code == 204
    card = await current_card(client)
    async with backend.engine.begin() as db:
        await db.execute(text("ALTER TABLE generated_examples RENAME TO unavailable_examples"))
    try:
        for response in (
            await client.post("/v1/study:draw"),
            await client.post(GENERATE, json={"cardId": card["cardId"]}),
        ):
            assert response.status_code == 500
            assert response.json()["detail"]["code"] == "INTERNAL_SERVER_ERROR"
    finally:
        async with backend.engine.begin() as db:
            await db.execute(text("ALTER TABLE unavailable_examples RENAME TO generated_examples"))


async def test_class_sense_count_follows_first_source_across_pages_and_classes(backend, student):
    client = backend.client
    first = "/v1/classes/1/readingTasks"
    second = "/v1/classes/2/readingTasks"
    async with backend.engine.begin() as db:
        await db.execute(text("INSERT INTO classes(id,owner,name) VALUES (2,1,'Other')"))
        await db.execute(text("INSERT INTO class_members(class_id,user_id) VALUES (2,:student)"),
                         {"student": student})
        await db.execute(text("""
            INSERT INTO articles(id,uploaded_by,uploaded_in_class_id,content)
            SELECT n,1,CASE WHEN n = 12 THEN 2 ELSE 1 END,'Read' FROM generate_series(2,12) n
        """))
        await db.execute(text("""
            INSERT INTO reading_tasks(id,class_id,article_id,created_by,status,published_by,published_at,title)
            SELECT id,uploaded_in_class_id,id,1,'published',1,now(),'Reading' FROM articles WHERE id > 1
        """))

    async def learning_flags(task):
        response = await client.post(f"{task}:lookupWord", json={"word": "read"})
        definitions = response.json()["senses"][0]["definitions"]
        return {d["defId"]: d["inLearning"] for d in definitions}

    assert (await client.get(first)).json()["myClassNewSenseCount"] == 0
    assert (await client.post(ADD, json={"defId": 1})).status_code == 204
    for task in (f"{first}/1", f"{first}/2", f"{second}/12"):
        assert await learning_flags(task) == {1: True, 2: False}
        assert (await client.post(f"{task}:addToLearning", json={"defId": 1})).status_code == 204
    for page, size, on_page in [(1, 10, 0), (2, 1, 1), (3, 0, 0)]:
        result = (await client.get(first, params={"page": page})).json()
        assert result["myClassNewSenseCount"] == 1
        assert len(result["readingTasks"]) == size
        assert sum(task["myStats"]["newSenseCount"] for task in result["readingTasks"]) == on_page
    assert (await client.get(second)).json()["myClassNewSenseCount"] == 0
    no_match = (await client.get(first, params={"q": "missing"})).json()
    assert no_match == {"readingTasks": [], "totalPages": 0, "page": 1, "myClassNewSenseCount": 1}
    assert (await client.post(f"{second}/12:addToLearning", json={"defId": 2})).status_code == 204
    assert (await client.get(second)).json()["myClassNewSenseCount"] == 1
    assert (await client.get(first)).json()["myClassNewSenseCount"] == 1

    client.cookies.clear()
    other = await client.post("/v1/auth/register", json={"log_id": "other", "password": "password123", "role": 1})
    async with backend.engine.begin() as db:
        await db.execute(text("INSERT INTO class_members(class_id,user_id) VALUES (1,:student)"),
                         {"student": other.json()["id"]})
    assert (await client.get(first)).json()["myClassNewSenseCount"] == 0
    assert await learning_flags(f"{first}/1") == {1: False, 2: False}
    for sense in (1, 2):
        assert (await client.post(ADD, json={"defId": sense})).status_code == 204
    assert (await client.get(first)).json()["myClassNewSenseCount"] == 2


async def test_exact_and_lemma_share_one_lookup_and_preserve_sense_across_articles(backend, student):
    client = backend.client
    tasks = "/v1/classes/1/readingTasks"
    async with backend.engine.begin() as db:
        for sql in (
            "UPDATE articles SET content='He ran a bakery.' WHERE id=1",
            "INSERT INTO articles(id,uploaded_by,uploaded_in_class_id,content) VALUES (2,1,1,'They run a cafe.')",
            """INSERT INTO reading_tasks(id,class_id,article_id,created_by,status,published_by,published_at,title)
               VALUES (2,1,2,1,'published',1,now(),'Second')""",
            """INSERT INTO words(word_id,spelling,phonetic_bre,entry_version,created_at,updated_at)
               VALUES (2,'run','rʌn',1,0,0),(3,'ran','ræn',1,0,0)""",
            """INSERT INTO word_poses(pose_id,word_id,part_of_speech,created_at,updated_at)
               VALUES (2,2,'verb',0,0),(3,3,NULL,0,0)""",
            """INSERT INTO definitions(def_id,word_pos_id,def_src,def_tgt,created_at,updated_at)
               VALUES (3,2,'move quickly','跑',0,0),(4,2,'manage','经营',0,0),(5,3,'past of run','过去式',0,0)""",
            """INSERT INTO examples(exp_id,def_id,ex_src,ex_tgt,created_at,updated_at)
               VALUES (3,4,'I run a shop.','我经营一家商店。',0,0)""",
        ):
            await db.execute(text(sql))

    response = await client.post(f"{tasks}/1:lookupWord", json={"word": "ran"})
    assert response.status_code == 200, response.text
    entry = response.json()
    assert entry["word"] == "ran" and entry["phoneticSymbol"]["bre"] == "ræn"
    assert [d["defId"] for d in entry["senses"][0]["definitions"]] == [5]
    lemma = entry["lemmaEntry"]
    assert lemma["word"] == "run" and lemma["phoneticSymbol"]["bre"] == "rʌn"
    assert lemma["senses"][0]["partOfSpeech"] == "verb"
    movement, business = lemma["senses"][0]["definitions"]
    assert movement["examples"] == [] and business["examples"][0]["src"] == "I run a shop."
    assert (await client.get("/v1/study/overview")).json()["totalCount"] == 0
    assert (await client.post(ADD, json={"defId": business["defId"]})).status_code == 204
    card = await current_card(client)
    assert card["content"]["word"] == "run" and card["content"]["targetDefinition"] == "经营"
    assert (await client.post("/v1/study:review", json={
        "cardId": card["cardId"], "rating": 4, "durationMs": 1200,
    })).status_code == 204
    history = f"/v1/study/cards/{card['cardId']}/reviewHistory"
    progress = (await client.get(history)).json()
    assert progress["reviewCount"] == 1 and progress["dueTime"]
    assert progress["recentReviews"][0]["rating"] == 4

    direct = await client.post(f"{tasks}/2:lookupWord", json={"word": "run"})
    assert "lemmaEntry" not in direct.json()
    assert business["inLearning"] is False
    assert direct.json()["senses"][0]["definitions"] == [movement, {**business, "inLearning": True}]
    again = (await client.post(f"{tasks}/1:lookupWord", json={"word": "ran"})).json()
    assert again["lemmaEntry"] == direct.json()
    assert again["senses"][0]["definitions"][0]["inLearning"] is False
    add_again = f"{tasks}/2:addToLearning"
    assert (await client.post(add_again, json={"defId": business["defId"]})).status_code == 204
    assert (await client.get(history)).json() == progress
    listing = (await client.get(tasks)).json()
    assert listing["myClassNewSenseCount"] == 1
    assert {task["title"]: task["myStats"]["newSenseCount"] for task in listing["readingTasks"]} == {
        "Reading": 1, "Second": 0,
    }
    async with backend.engine.connect() as db:
        saved = (await db.execute(text("""
            SELECT id, source_article_id, source_task_id, due FROM learning_cards WHERE student_id=:student
        """), {"student": student})).one()
        assert saved == (card["cardId"], 1, 1, datetime.fromisoformat(progress["dueTime"]))

    assert (await client.post(add_again, json={"defId": movement["defId"]})).status_code == 204
    async with backend.engine.connect() as db:
        cards = await db.execute(text("""
            SELECT sense_id, source_article_id, source_task_id, repetitions FROM learning_cards
            WHERE student_id=:student ORDER BY sense_id
        """), {"student": student})
        assert cards.all() == [(3, 2, 2, 0), (4, 1, 1, 1)]
        stats = await db.execute(text("""
            SELECT task_id, lookup_count, new_sense_count FROM reading_stats
            WHERE student_id=:student ORDER BY task_id
        """), {"student": student})
        assert stats.all() == [(1, 2, 1), (2, 1, 1)]


async def test_lookup_to_review_preserves_selected_sense(backend, student):
    client = backend.client
    base = "/v1/classes/1/readingTasks"
    lookup = await client.post(f"{base}/1:lookupWord", json={"word": "read"})
    assert lookup.status_code == 200, lookup.text
    definitions = lookup.json()["senses"][0]["definitions"]
    assert [item["definition"]["target"] for item in definitions] == ["解读", "攻读"]
    selected = definitions[1]["defId"]
    assert (await client.get(base)).json()["myClassNewSenseCount"] == 0
    for _ in range(2):
        added = await client.post(f"{base}/1:addToLearning", json={"defId": selected})
        assert added.status_code == 204, added.text

    stats = (await client.get(base)).json()["readingTasks"][0]["myStats"]
    assert stats["lookupCount"] == stats["newSenseCount"] == 1
    overview = (await client.get("/v1/study/overview")).json()
    assert overview["totalCount"] == overview["newCount"] == 1
    draw = await client.post("/v1/study:draw")
    card = draw.json()["card"]
    assert card["senseId"] == selected
    assert not card["content"]["canGenerate"] and card["content"]["generatedExamples"] == []
    assert (await client.post(GENERATE, json={"cardId": card["cardId"]})).status_code == 503
    assert card["content"]["targetDefinition"] == "攻读"
    assert card["content"]["contexts"] == [{"text": "I read law.", "translation": "我攻读法律。"}]

    reviewed = await client.post(
        "/v1/study:review", json={"cardId": card["cardId"], "rating": 3, "durationMs": 1500}
    )
    assert reviewed.status_code == 204, reviewed.text
    assert (await client.get(base)).json()["myClassNewSenseCount"] == 1
    async with backend.engine.connect() as db:
        result = await db.execute(text("""
            SELECT student_id, source_task_id, source_article_id, repetitions, rating, duration_ms
            FROM learning_cards c JOIN review_logs r ON r.card_id = c.id
        """))
        assert result.one() == (student, 1, 1, 1, 3, 1500)


async def test_same_word_senses_have_independent_schedules_and_logs(backend, student):
    client = backend.client
    for sense in (2, 1):
        response = await client.post(ADD, json={"defId": sense})
        assert response.status_code == 204

    async def snapshot():
        async with backend.engine.connect() as db:
            rows = await db.execute(text("SELECT * FROM learning_cards WHERE student_id=:student"),
                                    {"student": student})
            return {row.sense_id: row for row in rows}

    cards = await snapshot()
    assert cards.keys() == {1, 2}
    assert cards[1].id != cards[2].id
    for sense, definition, rating in [(2, "攻读", 4), (1, "解读", 1)]:
        card = await current_card(client)
        assert card["content"]["word"] == "read"
        assert card["content"]["targetDefinition"] == definition
        assert card["senseId"] == sense and card["cardId"] == cards[sense].id
        result = await client.post("/v1/study:review", json={
            "cardId": card["cardId"], "rating": rating, "durationMs": 800 * rating,
        })
        assert result.status_code == 204
        updated = await snapshot()
        other = 1 if sense == 2 else 2
        assert updated[other] == cards[other]
        assert updated[sense].repetitions == 1
        assert updated[sense].due > updated[sense].last_review
        cards = updated

    assert cards[1].due < cards[2].due
    for sense, rating in [(2, 4), (1, 1)]:
        history = (await client.get(f"/v1/study/cards/{cards[sense].id}/reviewHistory")).json()
        assert history["reviewCount"] == 1
        assert datetime.fromisoformat(history["dueTime"]) == cards[sense].due
        assert [(r["rating"], r["durationMs"]) for r in history["recentReviews"]] == [(rating, 800 * rating)]
    stats = (await client.get(STATISTICS)).json()
    assert stats["reviewCount"] == 2 and stats["ratingCounts"] == [1, 0, 0, 1]


@pytest.fixture
async def reading_member(backend, student):
    """为已有阅读任务的教师建立独立会话，学生通过接口查词并建卡。"""
    client = backend.client
    student_session = client.cookies[SESSION_COOKIE_NAME]
    await backend.redis.set("reading-owner", UserSession(user_id=1, role=Role.TEACHER).model_dump_json())
    client.cookies.clear()
    client.cookies.set(SESSION_COOKIE_NAME, "reading-owner")
    invite = await client.post("/v1/classes/1:createJoinLink", json={})
    assert invite.status_code == 201, invite.text

    client.cookies.set(SESSION_COOKIE_NAME, student_session)
    task = "/v1/classes/1/readingTasks/1"
    lookup = await client.post(f"{task}:lookupWord", json={"word": "read"})
    assert lookup.status_code == 200, lookup.text
    added = await client.post(f"{task}:addToLearning", json={"defId": 2})
    assert added.status_code == 204, added.text
    return student_session, invite.json()["invite_code"]


async def assert_task_hidden_and_card_reviewable(client):
    assert (await client.get(STATISTICS)).json()["studyDays"] == 1
    assert (await client.get("/v1/classes")).json() == []
    assert (await client.get("/v1/classes/1")).status_code == 404
    assert (await client.get("/v1/classes/1/readingTasks")).status_code == 404
    task = "/v1/classes/1/readingTasks/1"
    assert (await client.get(f"{task}?view=FULL")).status_code == 404
    assert (await client.post(f"{task}:lookupWord", json={"word": "read"})).status_code == 404
    assert (await client.post(f"{task}:addToLearning", json={"defId": 1})).status_code == 404
    draw = await client.post("/v1/study:draw")
    card = draw.json()["card"]
    assert card["senseId"] == 2
    reviewed = await client.post(
        "/v1/study:review", json={"cardId": card["cardId"], "rating": 3, "durationMs": 1500}
    )
    assert reviewed.status_code == 204, reviewed.text
    stats = (await client.get(STATISTICS)).json()
    assert stats["reviewCount"] == 1 and stats["durationMs"] == 1500


@pytest.mark.parametrize("action", ["leave", "remove"])
async def test_leave_preserves_review_and_rejoin_restores_stats(backend, student, reading_member, action):
    student_session, invite_code = reading_member
    client = backend.client
    base = "/v1/classes/1/readingTasks"
    before_page = (await client.get(base)).json()
    assert before_page["myClassNewSenseCount"] == 1
    before = before_page["readingTasks"][0]["myStats"]
    assert before["lookupCount"] == before["newSenseCount"] == 1
    renamed = await client.patch("/v1/auth/profile", json={"nickname": "阅读小组长"})
    assert renamed.status_code == 200
    assert (await client.get(base)).json() == before_page
    if action == "remove":
        client.cookies.set(SESSION_COOKIE_NAME, "reading-owner")
        left = await client.delete(f"/v1/classes/1/members/{student}")
        client.cookies.set(SESSION_COOKIE_NAME, student_session)
    else:
        left = await client.post("/v1/classes/1:leave")
    assert left.status_code == 204 and not left.content
    assert (await client.post("/v1/classes/1:leave")).status_code == 403
    await assert_task_hidden_and_card_reviewable(client)

    client.cookies.set(SESSION_COOKIE_NAME, "reading-owner")
    assert (await client.post("/v1/classes/1:leave")).status_code == 403
    assert "myClassNewSenseCount" not in (await client.get(base)).json()
    stats = (await client.get(f"{base}/1/studentStats")).json()["studentStats"]
    assert len(stats) == 1
    assert stats[0]["studentId"] == student and stats[0]["hasLeftClass"] is True
    assert stats[0]["nickname"] == "阅读小组长"
    assert stats[0]["lookupCount"] == stats[0]["newSenseCount"] == 1

    client.cookies.set(SESSION_COOKIE_NAME, student_session)
    joined = await client.post("/v1/classes:join", json={"invite_code": invite_code})
    assert joined.status_code == 200 and joined.json() is True
    assert (await client.get(base)).json() == before_page
    assert (await client.post(f"{base}/1:addToLearning", json={"defId": 2})).status_code == 204
    assert (await client.get("/v1/study/overview")).json()["totalCount"] == 1
    client.cookies.set(SESSION_COOKIE_NAME, "reading-owner")
    restored = (await client.get(f"{base}/1/studentStats")).json()["studentStats"]
    assert restored == [{**stats[0], "hasLeftClass": False}]


@pytest.mark.parametrize("action", ["leave", "remove", "delete"])
async def test_existing_reading_window_keeps_heartbeat_but_cannot_reenter(backend, student, reading_member, action):
    """退班或删班后，旧窗口仍能心跳，新窗口不能进入或接管计时。"""
    student_session, _ = reading_member
    client = backend.client
    task = "/v1/classes/1/readingTasks/1"
    window = {"windowId": str(uuid4())}
    assert (await client.post(f"{task}:enter", json=window)).status_code == 204
    if action == "leave":
        assert (await client.post("/v1/classes/1:leave")).status_code == 204
    else:
        client.cookies.set(SESSION_COOKIE_NAME, "reading-owner")
        path = "/v1/classes/1" if action == "delete" else f"/v1/classes/1/members/{student}"
        assert (await client.delete(path)).status_code == 204
        client.cookies.set(SESSION_COOKIE_NAME, student_session)

    denied = await client.post(f"{task}:enter", json={"windowId": str(uuid4())})
    assert denied.status_code == 404 and denied.json()["detail"]["code"] == "READING_TASK_NOT_FOUND"
    assert (await client.post(f"{task}:heartbeat", json=window)).status_code == 204


async def test_only_owner_can_delete_class_and_review_survives(backend, reading_member):
    student_session, invite_code = reading_member
    client = backend.client
    classroom = "/v1/classes/1"
    assert (await client.delete(classroom)).status_code == 403

    other = await client.post(
        "/v1/auth/register",
        json={"log_id": "other-teacher", "password": "password123", "role": 2},
    )
    assert other.status_code == 200, other.text
    client.cookies.clear()
    client.cookies.set(SESSION_COOKIE_NAME, other.cookies[SESSION_COOKIE_NAME])
    denied = await client.delete(classroom)
    assert denied.status_code == 404 and denied.json()["detail"]["code"] == "CLASS_NOT_FOUND"

    client.cookies.set(SESSION_COOKIE_NAME, "reading-owner")
    assert (await client.get(classroom)).json()["member_count"] == 1
    deleted = await client.delete(classroom)
    assert deleted.status_code == 204 and not deleted.content
    assert (await client.delete(classroom)).status_code == 404
    assert (await client.get("/v1/classes")).json() == []
    assert (await client.get(f"{classroom}/readingTasks/1/studentStats")).status_code == 404
    assert (await client.post(f"{classroom}:createJoinLink", json={})).status_code == 404

    client.cookies.set(SESSION_COOKIE_NAME, student_session)
    expired = await client.post("/v1/classes:join", json={"invite_code": invite_code})
    assert expired.status_code == 404 and expired.json()["detail"]["code"] == "INVITE_NOT_FOUND"
    await assert_task_hidden_and_card_reviewable(client)
    async with backend.engine.connect() as db:
        assert await db.scalar(text("SELECT deleted_at FROM classes WHERE id = 1")) is not None
        card = await db.execute(text("SELECT source_task_id, source_article_id, repetitions FROM learning_cards"))
        assert card.one() == (1, 1, 1)


async def add_card(engine, student, sense, queue=0):
    async with engine.begin() as db:
        return await db.scalar(text("""
            INSERT INTO learning_cards(student_id,sense_id,target_word,source_article_id,
                                       source_task_id,state,queue,due)
            VALUES (:student,:sense,'read',1,1,:queue,:queue,'2026-01-01 02:00:00+00')
            RETURNING id
        """), {"student": student, "sense": sense, "queue": queue})


async def test_statistics_empty_and_first_creation_only(backend, student):
    client = backend.client
    response = await client.get(STATISTICS)
    assert response.status_code == 200, response.text
    assert response.headers["cache-control"] == "no-store"
    empty = response.json()
    assert empty["studyDays"] == empty["reviewCount"] == empty["durationMs"] == 0
    assert empty["ratingCounts"] == [0, 0, 0, 0]
    assert len(empty["recentDays"]) == 7
    assert all(day["reviewCount"] == day["durationMs"] == day["newSenseCount"] == 0
               for day in empty["recentDays"])
    for _ in range(2):
        assert (await client.post(ADD, json={"defId": 1})).status_code == 204
    stats = (await client.get(STATISTICS)).json()
    assert stats["studyDays"] == 1 and stats["reviewCount"] == 0
    assert sum(day["newSenseCount"] for day in stats["recentDays"]) == 1


async def test_statistics_beijing_boundaries_and_all_ratings(backend, student, monkeypatch):
    class Clock(datetime):
        @classmethod
        def now(cls, tz=None):
            return datetime(2026, 12, 20, 16, 30, tzinfo=UTC).astimezone(tz)

    monkeypatch.setattr(router, "datetime", Clock)
    client = backend.client
    first = await add_card(backend.engine, student, 1)
    await add_card(backend.engine, student, 2)
    async with backend.engine.begin() as db:
        await db.execute(text("""
            UPDATE learning_cards SET created_at = CASE WHEN sense_id = 1
                THEN TIMESTAMPTZ '2026-12-14 15:59:59.999+00'
                ELSE TIMESTAMPTZ '2026-12-20 16:00+00' END
        """))
        await db.execute(text("""
            INSERT INTO review_logs(card_id,review_time,scheduled_days,difficulty,stability,
                                    learning_steps,state,rating,duration_ms)
            SELECT :card, t, 0, 0, 0, 0, 1, 1, 100 FROM (VALUES
                (TIMESTAMPTZ '2026-12-14 15:59:59.999+00'),
                (TIMESTAMPTZ '2026-12-14 16:00+00'),
                (TIMESTAMPTZ '2026-12-20 15:59:59.999+00'),
                (TIMESTAMPTZ '2026-12-21 16:00+00')
            ) times(t)
        """), {"card": first})
    for rating in (1, 2, 3, 4, 3, 3):
        result = await client.post("/v1/study:review", json={
            "cardId": first, "rating": rating, "durationMs": 650,
        })
        assert result.status_code == 204, result.text
    stats = (await client.get(STATISTICS)).json()
    assert stats == {
        "studyDays": 4, "reviewCount": 9, "durationMs": 4200, "ratingCounts": [4, 1, 3, 1],
        "recentDays": [
            {"date": f"2026-12-{day}", "newSenseCount": new, "reviewCount": count, "durationMs": ms}
            for day, (new, count, ms) in enumerate([
                (0, 1, 100), (0, 0, 0), (0, 0, 0), (0, 0, 0), (0, 0, 0), (0, 1, 100), (1, 6, 3900),
            ], start=15)
        ],
    }


async def test_statistics_require_current_student(backend, reading_member):
    client = backend.client
    card = await current_card(client)
    assert (await client.post("/v1/study:review", json={
        "cardId": card["cardId"], "rating": 4, "durationMs": 1200,
    })).status_code == 204
    client.cookies.set(SESSION_COOKIE_NAME, "reading-owner")
    assert (await client.get(STATISTICS)).status_code == 403
    client.cookies.clear()
    assert (await client.get(STATISTICS)).status_code == 401
    other = await client.post("/v1/auth/register", json={"log_id": "other", "password": "password123", "role": 1})
    assert other.status_code == 200
    stats = (await client.get(STATISTICS)).json()
    assert stats["studyDays"] == stats["reviewCount"] == stats["durationMs"] == 0
    assert stats["ratingCounts"] == [0, 0, 0, 0]


async def test_review_history_is_read_only_and_scoped_to_one_sense(backend, student):
    client = backend.client
    first = await add_card(backend.engine, student, 1)
    second = await add_card(backend.engine, student, 2)
    url = f"/v1/study/cards/{first}/reviewHistory"
    empty = {"state": 0, "reviewCount": 0, "dueTime": None, "recentReviews": []}
    response = await client.get(url)
    assert response.status_code == 200, response.text
    assert response.headers["cache-control"] == "no-store"
    assert response.json() == empty
    for index, rating in enumerate([1, 2, 3, 4, 1, 3]):
        result = await client.post("/v1/study:review", json={
            "cardId": first, "rating": rating, "durationMs": 1000 + index,
        })
        assert result.status_code == 204, result.text

    async with backend.engine.begin() as db:
        # Equal timestamps must still yield the newest five submissions, in order.
        await db.execute(text("UPDATE review_logs SET review_time = '2026-12-20 01:00:00+00'"))
        snapshot = text("SELECT * FROM learning_cards WHERE id=:card")
        before = (await db.execute(snapshot, {"card": first})).one()
    history = (await client.get(url)).json()
    assert history["reviewCount"] == 6
    assert history["state"] == before.state
    assert datetime.fromisoformat(history["dueTime"]) == before.due
    assert [(item["rating"], item["durationMs"]) for item in history["recentReviews"]] == [
        (3, 1005), (1, 1004), (4, 1003), (3, 1002), (2, 1001),
    ]
    assert (await client.get(f"/v1/study/cards/{second}/reviewHistory")).json() == empty
    async with backend.engine.connect() as db:
        assert (await db.execute(snapshot, {"card": first})).one() == before
        assert await db.scalar(text("SELECT count(*) FROM review_logs")) == 6


async def test_teacher_removal_keeps_existing_ratings_and_rejects_revoked_invite(
    backend, student, reading_member
):
    client = backend.client
    student_session, invite_code = reading_member
    card = await current_card(client)
    url = f"/v1/study/cards/{card['cardId']}/reviewHistory"
    reviewed = await client.post(
        "/v1/study:review", json={"cardId": card["cardId"], "rating": 3, "durationMs": 1200}
    )
    assert reviewed.status_code == 204
    before = (await client.get(url)).json()
    assert before["reviewCount"] == 1
    client.cookies.set(SESSION_COOKIE_NAME, "reading-owner")
    assert (await client.delete(f"/v1/classes/1/members/{student}")).status_code == 204
    assert (await client.post("/v1/classes/1:revokeJoinLink")).status_code == 204
    client.cookies.set(SESSION_COOKIE_NAME, student_session)
    invalid = await client.post("/v1/classes:join", json={"invite_code": invite_code})
    assert invalid.status_code == 404
    assert (await client.get("/v1/classes/1")).status_code == 404
    assert (await client.get(url)).json() == before


async def test_review_history_access_after_leaving_and_across_accounts(backend, reading_member):
    client = backend.client
    card = await current_card(client)
    url = f"/v1/study/cards/{card['cardId']}/reviewHistory"
    assert (await client.post("/v1/classes/1:leave")).status_code == 204
    assert (await client.get(url)).status_code == 200
    assert (await client.get("/v1/study/cards/0/reviewHistory")).status_code == 422
    async with backend.engine.begin() as db:
        await db.execute(text("UPDATE learning_cards SET queue=-1 WHERE id=:id"), {"id": card["cardId"]})
    assert (await client.get(url)).status_code == 404
    async with backend.engine.begin() as db:
        await db.execute(text("UPDATE learning_cards SET queue=0 WHERE id=:id"), {"id": card["cardId"]})
    client.cookies.set(SESSION_COOKIE_NAME, "reading-owner")
    assert (await client.get(url)).status_code == 403
    client.cookies.clear()
    assert (await client.get(url)).status_code == 401
    other = await client.post("/v1/auth/register", json={"log_id": "other", "password": "password123", "role": 1})
    assert other.status_code == 200
    denied = await client.get(url)
    assert denied.status_code == 404 and denied.json()["detail"]["code"] == "LEARNING_CARD_NOT_FOUND"


async def test_new_card_precedes_later_learning_card(backend, student, monkeypatch):
    class Clock(datetime):
        @classmethod
        def now(cls, tz=None):
            return datetime(2026, 1, 1, 1, tzinfo=UTC).astimezone(tz)

    monkeypatch.setattr(router, "datetime", Clock)
    early = await add_card(backend.engine, student, 1, queue=1)
    client = backend.client
    overview = await client.get("/v1/study/overview")
    assert overview.json()["earlyCount"] == 1
    assert (await current_card(client))["cardId"] == early

    new = await add_card(backend.engine, student, 2)
    assert (await current_card(client))["cardId"] == new


async def test_log_failure_rolls_back_card(backend, student):
    card = await add_card(backend.engine, student, 1)
    body = {"cardId": card, "rating": 3, "durationMs": 1234}
    snapshot = text("SELECT * FROM learning_cards WHERE id=:id")
    async with backend.engine.begin() as db:
        before = (await db.execute(snapshot, {"id": card})).one()
        await db.execute(text(
            "ALTER TABLE review_logs ADD CONSTRAINT reject_test_log CHECK (duration_ms <> 1234)"
        ))
    try:
        response = await backend.client.post("/v1/study:review", json=body)
        assert response.status_code == 500, response.text
        async with backend.engine.connect() as db:
            assert (await db.execute(snapshot, {"id": card})).one() == before
            assert await db.scalar(text("SELECT count(*) FROM review_logs")) == 0
    finally:
        async with backend.engine.begin() as db:
            await db.execute(text("ALTER TABLE review_logs DROP CONSTRAINT reject_test_log"))

    # A separate successful submission rules out unrelated failures in the rating path.
    response = await backend.client.post("/v1/study:review", json={**body, "durationMs": 5678})
    assert response.status_code == 204, response.text
    async with backend.engine.connect() as db:
        assert await db.scalar(text("SELECT repetitions FROM learning_cards")) == 1
        log = await db.execute(text("SELECT card_id, rating, duration_ms FROM review_logs"))
        assert log.one() == (card, 3, 5678)
