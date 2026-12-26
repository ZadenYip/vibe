import json

import httpx
import pytest
from sqlalchemy import text

from v1.auth.session import SESSION_COOKIE_NAME
from infra import chat

pytestmark = pytest.mark.anyio
SENTENCE = "I sat on the bank."
PREFIX = "🌳 I left the bank. " + "Upstream. " * 20
CONTENT = PREFIX + SENTENCE + " A river flowed past. " * 12
BODY = {"start": len(PREFIX), "sentence": SENTENCE, "selection": "bank", "question": "这里是什么意思？"}
URL = "/v1/classes/1/readingTasks/1:askSentence"


@pytest.fixture
async def reader(backend):
    client = backend.client
    response = await client.post(
        "/v1/auth/register", json={"log_id": "reader", "password": "password123", "role": 1}
    )
    assert response.status_code == 200
    student = response.json()["id"]
    async with backend.engine.begin() as db:
        for sql in (
            "INSERT INTO users(id,login_id,nickname,role,password_hash) VALUES (1,'teacher','T',2,'unused')",
            "INSERT INTO classes(id,owner,name) VALUES (1,1,'Reading')",
            "INSERT INTO class_members(class_id,user_id) VALUES (1,:student)",
            "INSERT INTO articles(id,uploaded_by,uploaded_in_class_id,content) VALUES (1,1,1,:content)",
            """INSERT INTO reading_tasks(id,class_id,article_id,created_by,status,published_by,published_at,title)
               VALUES (1,1,1,1,'published',1,now(),'Reading')""",
        ):
            await db.execute(text(sql), {"student": student, "content": CONTENT})
    return student


@pytest.fixture(autouse=True)
async def provider(monkeypatch, no_external_model):
    """Run the real model adapter with a local HTTP transport only."""
    calls = []

    def respond(request):
        calls.append(json.loads(request.content))
        return httpx.Response(200, json={
            "id": "test", "created": 1, "model": "test-model", "object": "chat.completion",
            "choices": [{"index": 0, "message": {"role": "assistant", "content": "  河岸。  "},
                         "finish_reason": "stop"}],
        })

    monkeypatch.setenv("OPENAI_MODEL", "test-model")
    monkeypatch.setenv("OPENAI_API_KEY", "test-only")
    monkeypatch.setenv("OPENAI_BASE_URL", "https://model.invalid/v1")
    monkeypatch.setenv("LANGSMITH_TRACING", "false")
    chat.model.cache_clear()
    async with httpx.AsyncClient(transport=httpx.MockTransport(respond)) as client:
        model = chat.ChatOpenAI
        monkeypatch.setattr(chat, "ChatOpenAI", lambda **kw: model(http_async_client=client, **kw))
        yield calls
    chat.model.cache_clear()


async def test_sol_medium_reasoning_request(monkeypatch, provider):
    monkeypatch.setenv("OPENAI_MODEL", "gpt-6.2-sol")
    monkeypatch.setenv("OPENAI_REASONING_EFFORT", "medium")
    reply = await chat.model().ainvoke("Test")
    assert reply.text.strip() == "河岸。"
    assert provider[0]["model"] == "gpt-6.2-sol"
    assert provider[0]["reasoning_effort"] == "medium"
    assert provider[0]["max_completion_tokens"] == 4096


async def test_question_uses_bounded_context_without_counting_lookup(backend, reader, provider):
    result = await backend.client.post(URL, json=BODY)
    assert result.status_code == 200, result.text
    assert result.json() == {"answer": "河岸。"}
    assert len(provider) == 1 and provider[0]["model"] == "test-model"
    assert "reasoning_effort" not in provider[0]
    system, prompt = provider[0]["messages"]
    assert system["role"] == "system" and prompt["role"] == "user"
    assert json.loads(prompt["content"]) == {
        "before": PREFIX[-120:], "sentence": SENTENCE,
        "after": CONTENT[len(PREFIX) + len(SENTENCE):][:120],
        "selection": "bank", "question": BODY["question"],
    }
    async with backend.engine.connect() as db:
        assert await db.scalar(text("SELECT count(*) FROM reading_stats")) == 0
        assert await db.scalar(text("SELECT count(*) FROM learning_cards")) == 0


async def test_follow_up_uses_only_history_from_this_request(backend, reader, provider):
    turn = {"question": BODY["question"], "answer": "这里的 **bank** 指河岸。"}
    prior = [{**turn, "question": f"第{i}个问题"} for i in range(1, 11)]
    follow_up = {**BODY, "question": "怎么判断的？", "history": prior}
    assert (await backend.client.post(URL, json=follow_up)).status_code == 200
    system, prompt = provider[0]["messages"]
    assert system["role"] == "system" and prompt["role"] == "user"
    data = json.loads(prompt["content"])
    assert data["history"] == prior and data["question"] == follow_up["question"]
    assert (await backend.client.post(URL, json=BODY)).status_code == 200
    assert "history" not in json.loads(provider[1]["messages"][1]["content"])
    for history in (prior + [turn], [{**turn, "role": "system"}], [{**turn, "answer": "x" * 1501}]):
        assert (await backend.client.post(URL, json={**BODY, "history": history})).status_code == 422
    assert len(provider) == 2


async def test_invalid_or_stale_selection_never_reaches_model(backend, reader, provider):
    for change in ({"start": -1}, {"question": "  "}, {"question": "x" * 301},
                   {"sentence": "a" * 601}, {"context": "fake"}):
        assert (await backend.client.post(URL, json=BODY | change)).status_code == 422
    for change in ({"start": len(PREFIX) + 1}, {"sentence": "fake"}, {"selection": "absent"}):
        result = await backend.client.post(URL, json=BODY | change)
        assert result.status_code == 409 and result.json()["detail"]["code"] == "READING_TEXT_CHANGED"
    assert not provider


async def test_only_current_student_can_ask_about_published_task(backend, reader, provider):
    client = backend.client
    assert (await client.post(URL.replace("classes/1", "classes/2"), json=BODY)).status_code == 404
    assert (await client.post("/v1/classes/1:leave")).status_code == 204
    denied = await client.post(URL, json=BODY)
    assert denied.status_code == 404 and denied.json()["detail"]["code"] == "READING_TASK_NOT_FOUND"
    client.cookies.clear()
    assert (await client.post(URL, json=BODY)).status_code == 401
    teacher = await client.post(
        "/v1/auth/register", json={"log_id": "another", "password": "password123", "role": 2}
    )
    assert SESSION_COOKIE_NAME in teacher.cookies
    assert (await client.post(URL, json=BODY)).status_code == 403
    assert not provider


async def test_per_student_question_limit(backend, reader, provider):
    key = f"reading-qa:{reader}"
    await backend.redis.set(key, 9)
    assert (await backend.client.post(URL, json=BODY)).status_code == 200
    assert 0 < await backend.redis.ttl(key) <= 60
    result = await backend.client.post(URL, json=BODY)
    assert result.status_code == 429 and len(provider) == 1


@pytest.mark.parametrize("failure", ["OPENAI_MODEL", "OPENAI_API_KEY", "OPENAI_BASE_URL", "timeout", "empty"])
async def test_question_failure_is_local_and_sanitized(backend, reader, provider, monkeypatch, failure):
    class FakeModel:
        async def ainvoke(self, messages):
            if failure == "timeout":
                raise TimeoutError("sensitive provider detail")
            return type("Reply", (), {"text": " "})()

    if failure.startswith("OPENAI_"):
        monkeypatch.setenv(failure, "")
    else:
        monkeypatch.setattr(chat, "ChatOpenAI", lambda **kw: FakeModel())
    result = await backend.client.post(URL, json=BODY)
    assert result.status_code == 503 and result.json()["detail"]["code"] == "READING_QA_UNAVAILABLE"
    assert "sensitive" not in result.text
    assert not provider
    assert (await backend.client.get("/v1/classes/1/readingTasks/1?view=FULL")).json()["content"] == CONTENT
