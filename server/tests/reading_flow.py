"""Opt-in browser integration test. Build web/dist before running pytest tests/reading_flow.py."""

import asyncio
import json
import socket
import subprocess
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
import uvicorn
from sqlalchemy import text

from infra import chat
from v1.reading_tasks import questions
from v1.study import simple_examples

ROOT = Path(__file__).resolve().parents[2]
EXAMPLES = [
    {"sentence": "We ate lunch on the river bank.", "targetForm": "bank", "translation": "我们在河岸上吃午饭。"},
    {"sentence": "The banks of this river are green.", "targetForm": "banks",
     "translation": "这条河的两岸是绿色的。", "targetTranslation": "两岸"},
    {"sentence": "A boat stopped near the muddy bank.", "targetForm": "bank", "translation": "一条船停在泥泞的河岸边。"},
]


@pytest.fixture
def model(backend, monkeypatch):
    for key in ("OPENAI_MODEL", "OPENAI_API_KEY", "OPENAI_BASE_URL"):
        monkeypatch.setenv(key, "simulation")

    async def respond(messages):
        instruction = messages[0][1]
        data = json.loads(messages[1][1])
        if instruction == questions.INSTRUCTION:
            assert data["selection"] == "bank"
            assert data["sentence"] == "We rested on the bank of the river."
            assert data["before"].endswith("five. ")
            first = "这里的 bank 是什么意思？"
            answer = "这里的 **bank** 指河岸，of the river 是线索。"
            if data["question"] == first:
                assert "history" not in data
                return SimpleNamespace(text=answer)
            assert data["question"] == "为什么不是银行？"
            assert data["history"] == [{"question": first, "answer": answer}]
            return SimpleNamespace(text="**of the river** 表明这是河流的一部分。")
        assert data["word"] == "bank" and data["targetDefinition"] == "河岸"
        if instruction == simple_examples.GENERATE:
            return SimpleNamespace(text=json.dumps({"examples": EXAMPLES}))
        assert instruction == simple_examples.VERIFY and data["examples"] == EXAMPLES
        return SimpleNamespace(text='{"accepted":[true,true,true]}')

    fake = SimpleNamespace(ainvoke=AsyncMock(side_effect=respond))
    monkeypatch.setattr(chat, "model", lambda: fake)
    return fake


@pytest.fixture
async def origin(backend):
    # The test backend already owns the lifespan and both container connections.
    config = uvicorn.Config(backend.app, lifespan="off", access_log=False, log_config=None)
    server = uvicorn.Server(config)
    with socket.create_server(("127.0.0.1", 0)) as sock:
        port = sock.getsockname()[1]
        task = asyncio.create_task(server.serve(sockets=[sock]))
        try:
            async with asyncio.timeout(10):
                while not server.started:
                    if task.done():
                        await task
                        pytest.fail("Test API stopped during startup")
                    await asyncio.sleep(0.02)
            yield f"http://127.0.0.1:{port}"
        finally:
            server.should_exit = True
            await task


@pytest.mark.anyio
@pytest.mark.parametrize("width", [1440, 390, 320])
async def test_reading_flow(backend, model, origin, width):
    demo = ROOT / "docker/pg/demo/reading.sql"
    async with backend.engine.connect() as connection:
        # The demo script has its own transaction. Only use the Testcontainers engine.
        await connection.execution_options(isolation_level="AUTOCOMMIT", no_parameters=True)
        await connection.exec_driver_sql(demo.read_text(encoding="utf-8"))

    out = ROOT / "tmp" / "reading-flow" / str(width)
    out.mkdir(parents=True, exist_ok=True)
    # Windows' selector event loop cannot create asyncio subprocesses.
    run = await asyncio.to_thread(
        subprocess.run, ["node", "tests/reading-flow.mjs", origin, str(width), str(out)],
        cwd=ROOT / "web", capture_output=True, encoding="utf-8", timeout=150,
    )
    assert run.returncode == 0, run.stderr
    browser = json.loads(run.stdout)
    assert model.ainvoke.await_count == 4
    async with backend.engine.connect() as db:
        result = await db.execute(text("""
            SELECT t.login_id AS teacher, s.login_id AS student, c.name AS class_name,
                   r.title, r.status, r.id AS task_id, a.id AS article_id,
                   s.id AS student_id, rs.reading_duration_seconds, rs.lookup_count, rs.new_sense_count,
                   l.id AS card_id, d.def_tgt, l.repetitions, l.due, g.examples,
                   log.rating, log.duration_ms, log.review_time
            FROM classes c
            JOIN users t ON t.id = c.owner AND t.role = 2
            JOIN class_members m ON m.class_id = c.id
            JOIN users s ON s.id = m.user_id AND s.role = 1
            JOIN reading_tasks r ON r.class_id = c.id AND r.published_by = t.id
            JOIN articles a ON a.id = r.article_id AND a.uploaded_by = t.id
            JOIN reading_stats rs ON rs.task_id = r.id AND rs.student_id = s.id
            JOIN learning_cards l ON l.student_id = s.id AND l.source_task_id = r.id AND l.source_article_id = a.id
            JOIN definitions d ON d.def_id = l.sense_id
            JOIN generated_examples g ON g.def_id = d.def_id AND g.card_id IS NULL
            JOIN review_logs log ON log.card_id = l.id
        """))
        row = result.mappings().one()
        assert await db.scalar(text("SELECT count(*) FROM learning_cards")) == 1
    assert (row.teacher, row.student, row.class_name) == ("flow_teacher", "flow_student", "英语阅读班")
    assert (row.title, row.status, row.def_tgt) == ("A Walk by the River", "published", "河岸")
    assert row.examples == EXAMPLES
    assert row.repetitions == 1 and row.rating == 4 and row.due > row.review_time
    assert 0 < row.reading_duration_seconds <= 60
    assert row.lookup_count == 2 and row.new_sense_count == 1
    assert browser == {
        "studentId": row.student_id, "readingDurationSeconds": row.reading_duration_seconds,
        "lookupCount": row.lookup_count, "newSenseCount": row.new_sense_count,
        "review": {"cardId": row.card_id, "rating": row.rating, "durationMs": row.duration_ms},
    }
    (out / "result.json").write_text(
        json.dumps({"browser": browser, "database": dict(row)}, ensure_ascii=False, indent=2, default=str),
        encoding="utf-8",
    )
