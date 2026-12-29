from uuid import UUID

from fastapi import APIRouter, HTTPException, Response
from pydantic import BaseModel, ConfigDict
from redis.exceptions import RedisError
from sqlalchemy import func
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import SQLAlchemyError

from infra.pg.pg import PGSessionDep
from infra.redis import RedisDep
from v1.auth.session import StudentUser
from v1.reading_tasks.common_router import ResourceId
from v1.reading_tasks.deps import ReadingTaskQuerySvcDep
from v1.reading_tasks.models import ReadingStat

router = APIRouter()


class ReadingWindow(BaseModel):
    model_config = ConfigDict(extra="forbid")
    windowId: UUID


# Keep ownership, clock and expiration changes in one Redis operation.
TICK = """
local key, window, action = KEYS[1], ARGV[1], ARGV[2]
local state = redis.call('HMGET', key, 'window', 'start')
local now = tonumber(redis.call('TIME')[1])
local elapsed = 0
if action == 'enter' then
    if state[1] == window and state[2] then return 0 end
else
    if not state[1] or not state[2] then return -1 end
    if state[1] ~= window then return -2 end
    local delta = now - tonumber(state[2])
    if delta >= 1 and delta <= 60 then elapsed = delta end
end
redis.call('HSET', key, 'window', window, 'start', now)
redis.call('EXPIRE', key, 90)
return elapsed
"""


def unavailable() -> HTTPException:
    return HTTPException(503, detail={
        "code": "READING_SERVICE_UNAVAILABLE", "message": "阅读计时暂时不可用",
    })


@router.post("/{task_id}:enter", status_code=204)
async def enter(
    class_id: ResourceId, task_id: ResourceId, body: ReadingWindow,
    user: StudentUser, service: ReadingTaskQuerySvcDep, redis: RedisDep,
) -> Response:
    try:
        await service.detail(class_id=class_id, task_id=task_id, user=user, full=False)
        key = f"reading:{class_id}:{task_id}:{user.user_id}"
        await redis.eval(TICK, 1, key, str(body.windowId), "enter")
    except (RedisError, SQLAlchemyError, OSError) as exc:
        raise unavailable() from exc
    return Response(status_code=204)


@router.post("/{task_id}:heartbeat", status_code=204)
async def heartbeat(
    class_id: ResourceId, task_id: ResourceId, body: ReadingWindow,
    user: StudentUser, session: PGSessionDep, redis: RedisDep,
) -> Response:
    key = f"reading:{class_id}:{task_id}:{user.user_id}"
    try:
        seconds = await redis.eval(TICK, 1, key, str(body.windowId), "heartbeat")
        if seconds == -1:
            raise HTTPException(410, detail={
                "code": "READING_STATE_EXPIRED", "message": "阅读状态已失效，请刷新页面重试",
            })
        if seconds == -2:
            raise HTTPException(409, detail={
                "code": "READING_WINDOW_REPLACED", "message": "检测到其他设备或窗口正在阅读",
            })
        if seconds > 0:
            # The clock has advanced. Never replay this interval on commit failure.
            stmt = insert(ReadingStat).values(
                student_id=user.user_id, task_id=task_id, reading_duration_seconds=seconds,
            ).on_conflict_do_update(
                index_elements=["student_id", "task_id"],
                set_={
                    "reading_duration_seconds": ReadingStat.reading_duration_seconds + seconds,
                    "updated_at": func.now(),
                },
            )
            await session.execute(stmt)
            await session.commit()
    except (RedisError, SQLAlchemyError, OSError) as exc:
        raise unavailable() from exc
    return Response(status_code=204)
