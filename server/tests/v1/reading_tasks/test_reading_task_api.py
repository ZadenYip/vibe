import pytest
from sqlalchemy import text

from v1.auth.session import SESSION_COOKIE_NAME

pytestmark = pytest.mark.anyio


async def register(client, login, role):
    response = await client.post(
        "/v1/auth/register", json={"log_id": login, "password": "password123", "role": role}
    )
    assert response.status_code == 200, response.text
    return response.json()["id"], client.cookies[SESSION_COOKIE_NAME]


async def test_teacher_lifecycle_and_student_access(backend):
    client = backend.client
    assert (await client.get("/v1/auth/me")).status_code == 401
    student_id, student_cookie = await register(client, "student01", 1)
    teacher_id, teacher_cookie = await register(client, "teacher01", 2)
    assert (await client.get("/v1/auth/me")).json() == {"id": teacher_id, "role": 2}
    async with backend.engine.begin() as connection:
        class_id = (await connection.execute(
            text("INSERT INTO classes(owner, name) VALUES (:id, 'Reading') RETURNING id"),
            {"id": teacher_id},
        )).scalar_one()
        await connection.execute(
            text("INSERT INTO class_members (class_id, user_id) VALUES (:class_id, :user_id)"),
            {"class_id": class_id, "user_id": student_id},
        )
    base = f"/v1/classes/{class_id}/readingTasks"
    assert (await client.get(base)).json() == {"readingTasks": [], "page": 1, "totalPages": 0}
    response = await client.post(f"{base}:getOrCreateDraft")
    assert response.status_code == 200, response.text
    draft = response.json()
    task = f"/v1/{draft['name']}"
    assert (await client.post(f"{task}:publish")).status_code == 400
    fields = {"title": "First", "requirements": "  Read aloud\n", "content": "First\nSecond"}
    saved = (await client.post(f"{task}:saveDraft", json=fields)).json()
    published = (await client.post(f"{task}:publish")).json()
    assert published["updateTime"] == saved["updateTime"]
    assert published["publishTime"].endswith("Z")
    response = await client.post(f"{task}:saveDraft", json=fields)
    assert response.status_code == 409
    assert (await client.patch(task, json={})).json() == published
    assert (await client.patch(task, json={"title": "Ignored", "content": " \n"})).status_code == 422
    assert (await client.get(task)).json()["title"] == fields["title"]
    edited = (await client.patch(task, json={"title": "Updated", "requirements": " \n"})).json()
    assert edited["requirements"] is None
    assert edited["content"] == fields["content"]
    assert edited["publishTime"] == published["publishTime"]
    assert (await client.post(f"{task}:publish")).json() == edited
    assert (await client.get(base, params={"page": "1.0"})).status_code == 422
    teacher_list = (await client.get(base)).json()["readingTasks"]
    assert set(teacher_list[0]) == {"name", "title", "publishTime"}
    stats = (await client.get(f"{task}/studentStats")).json()
    assert stats["studentStats"][0]["studentId"] == student_id
    assert stats["studentStats"][0]["readingDurationSeconds"] == 0
    response = await client.post("/v1/auth/logout")
    assert response.status_code == 204
    assert await backend.redis.get(teacher_cookie) is None
    assert (await client.get("/v1/auth/me")).status_code == 401

    client.cookies.set(SESSION_COOKIE_NAME, student_cookie)
    assert (await client.post(f"{base}:getOrCreateDraft")).status_code == 403
    response = await client.get(base)
    assert response.json()["readingTasks"][0]["myStats"] == {
        "readingDurationSeconds": 0, "lookupCount": 0, "newSenseCount": 0,
    }
    assert "content" not in (await client.get(task)).json()
    assert (await client.get(task, params={"view": "FULL"})).json()["content"] == fields["content"]
    async with backend.engine.begin() as connection:
        assert (await connection.execute(text("SELECT count(*) FROM reading_stats"))).scalar_one() == 0
        await connection.execute(
            text("DELETE FROM class_members WHERE class_id = :id"), {"id": class_id}
        )
    response = await client.get(task, params={"view": "FULL"})
    assert response.status_code == 404
    assert response.json()["detail"]["code"] == "READING_TASK_NOT_FOUND"


async def test_stats_summary_and_filters_use_current_members_across_pages(backend):
    client = backend.client
    student, student_cookie = await register(client, "reader", 1)
    _, owner_cookie = await register(client, "owner", 2)
    created = await client.post("/v1/classes", json={"name": "统计班"})
    class_id = created.json()["id"]
    base = f"/v1/classes/{class_id}/readingTasks"
    draft = (await client.post(f"{base}:getOrCreateDraft")).json()
    task = f"/v1/{draft['name']}"
    url = f"{task}/studentStats"
    assert (await client.get(url)).status_code == 404
    fields = {"title": "Reading", "requirements": None, "content": "A short story."}
    assert (await client.post(f"{task}:saveDraft", json=fields)).status_code == 200
    assert (await client.post(f"{task}:publish")).status_code == 200
    empty = (await client.get(url)).json()
    assert empty["summary"] == {
        "memberCount": 0, "recordedCount": 0, "leftCount": 0,
        "readingDurationSeconds": 0, "lookupCount": 0, "newSenseCount": 0,
    }
    assert empty["totalPages"] == 0
    assert (await client.get(url + "?group=other")).status_code == 422

    async with backend.engine.begin() as db:
        await db.execute(text("""
            INSERT INTO users(id,login_id,nickname,role,password_hash)
            SELECT n, 'test' || n, '同名', 1, 'unused' FROM generate_series(1,13) AS n
        """))
        await db.execute(text("""
            INSERT INTO class_members(class_id,user_id)
            SELECT :class_id,n FROM generate_series(1,12) AS n
        """), {"class_id": class_id})
        await db.execute(text("""
            INSERT INTO class_members(class_id,user_id) VALUES (:class_id,:student)
        """), {"class_id": class_id, "student": student})
        await db.execute(text("""
            INSERT INTO reading_stats(student_id,task_id,reading_duration_seconds,lookup_count,new_sense_count)
            VALUES (1,:task,0,2,0), (:student,:task,95,3,1), (13,:task,500,10,6)
        """), {"student": student, "task": int(task.split("/")[-1])})
    expected = {
        "memberCount": 13, "recordedCount": 2, "leftCount": 1,
        "readingDurationSeconds": 95, "lookupCount": 5, "newSenseCount": 1,
    }
    for params, pages, ids in (
        ("page=2", 2, [11, 12, student, 13]),
        ("group=recorded", 1, [1, student]),
        ("group=unrecorded&page=2", 2, [12]),
        ("group=left", 1, [13]),
        ("group=left&page=2", 1, []),
    ):
        result = (await client.get(f"{url}?{params}")).json()
        assert result["summary"] == expected
        assert result["totalPages"] == pages
        assert [row["studentId"] for row in result["studentStats"]] == ids
    assert (await client.delete(f"/v1/classes/{class_id}/members/{student}")).status_code == 204
    assert (await client.get(url)).json()["summary"] == {
        "memberCount": 12, "recordedCount": 1, "leftCount": 2,
        "readingDurationSeconds": 0, "lookupCount": 2, "newSenseCount": 0,
    }
    client.cookies.set(SESSION_COOKIE_NAME, student_cookie)
    assert (await client.get(url + "?group=left")).status_code == 403
    client.cookies.clear()
    await register(client, "other", 2)
    assert (await client.get(url)).status_code == 404
    client.cookies.clear()
    client.cookies.set(SESSION_COOKIE_NAME, owner_cookie)
    assert (await client.delete(f"/v1/classes/{class_id}")).status_code == 204
    assert (await client.get(url)).status_code == 404
