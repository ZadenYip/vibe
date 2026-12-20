import json
import logging

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field
from redis.asyncio import Redis
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncEngine

from infra import chat
from infra.redis import RedisDep
from v1.auth.session import StudentUser
from v1.study.simple_examples import Batch, generate

logger = logging.getLogger(__name__)
router = APIRouter()

READ = text("""
    SELECT examples FROM generated_examples
    WHERE def_id = :sense AND (card_id IS NULL OR card_id = :card)
    ORDER BY card_id NULLS LAST LIMIT 1
""")
SOURCE = text("""
    SELECT w.spelling, p.part_of_speech, d.def_src, d.def_tgt, e.ex_src
    FROM definitions d JOIN word_poses p ON p.pose_id = d.word_pos_id
    JOIN words w ON w.word_id = p.word_id LEFT JOIN examples e ON e.def_id = d.def_id
    WHERE d.def_id = :sense ORDER BY e.exp_id
""")
WRITE = text("""
    INSERT INTO generated_examples(def_id, card_id, examples)
    VALUES (:sense, :card, CAST(:examples AS jsonb))
    ON CONFLICT (def_id, card_id) DO UPDATE
    SET examples = excluded.examples, generated_at = CURRENT_TIMESTAMP
""")


def rotate(items: list[dict], repetitions: int) -> list[dict]:
    if not items:
        return []
    index = repetitions % len(items)
    return items[index:] + items[:index]


async def for_review(session, card) -> list[dict]:
    # Older demo databases may not yet have applied 003_generated_examples.sql.
    try:
        items = await session.scalar(READ, {"sense": card.sense_id, "card": card.id})
        if not items:
            return []
        return rotate(Batch(examples=items).model_dump()["examples"], card.repetitions)
    except (SQLAlchemyError, ValueError) as exc:
        logger.warning("Cannot read optional examples (%s)", type(exc).__name__)
        return []


class GenerateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    cardId: int = Field(gt=0, le=2**63 - 1)
    regenerate: bool = False


async def ensure_examples(
    engine: AsyncEngine, redis: Redis, student: int, sense: int, card: int | None = None,
    regenerate: bool = False,
) -> list[dict]:
    # Shared batches are immutable to students. Only explicit replacements are card-specific.
    lock_key = f"examples:card:{card}" if regenerate else f"examples:sense:{sense}"
    lock = redis.lock(lock_key, timeout=90, blocking=False)
    if not await lock.acquire():
        raise HTTPException(409, detail={"code": "EXAMPLES_PENDING", "message": "例句正在生成，请稍后再试。"})
    try:
        async with engine.connect() as conn:
            existing = await conn.scalar(READ, {"sense": sense, "card": card})
            if existing and not regenerate:
                return existing
            rows = (await conn.execute(SOURCE, {"sense": sense})).all()
        entry = rows[0]
        if not chat.configured() or not (entry.def_src or entry.def_tgt):
            raise ValueError("Missing model or definition")
        references = [row.ex_src for row in rows if row.ex_src]
        previous = [item["sentence"] for item in existing or []]
        material = {
            "word": entry.spelling, "partOfSpeech": entry.part_of_speech,
            "sourceDefinition": entry.def_src, "targetDefinition": entry.def_tgt,
            "referenceExamples": references[:3], "previousExamples": previous,
        }
        key = f"examples:limit:{student}"
        async with redis.pipeline(transaction=True) as pipe:
            count, _ = await pipe.incr(key).expire(key, 60, nx=True).execute()
        if count > 10:
            raise HTTPException(429, detail={"code": "EXAMPLES_LIMIT", "message": "生成次数过多，请稍后再试。"})
        items = await generate(material, references + previous)
        async with engine.begin() as conn:
            await conn.execute(WRITE, {
                "sense": sense, "card": card if regenerate else None,
                "examples": json.dumps(items, ensure_ascii=False),
            })
        return items
    finally:
        await lock.release()


async def after_add(engine: AsyncEngine, redis: Redis, student: int, sense: int) -> None:
    try:
        await ensure_examples(engine, redis, student, sense)
    except HTTPException:
        # Another worker is generating this sense or the student reached the limit.
        return
    except Exception as exc:
        logger.warning("Background examples unavailable (%s)", type(exc).__name__)


@router.post("/study:generateExamples")
async def generate_examples(body: GenerateRequest, request: Request, user: StudentUser, redis: RedisDep):
    engine = request.app.state.pg_engine
    async with engine.connect() as conn:
        card = (await conn.execute(text("""
            SELECT sense_id, repetitions FROM learning_cards
            WHERE student_id = :student AND id = :card AND queue >= 0
        """), {"student": user.user_id, "card": body.cardId})).one_or_none()
    if not card:
        raise HTTPException(404, detail={"code": "LEARNING_CARD_NOT_FOUND", "message": "卡片不可用"})
    try:
        items = await ensure_examples(
            engine, redis, user.user_id, card.sense_id, body.cardId, body.regenerate,
        )
        return {"generatedExamples": rotate(items, card.repetitions)}
    except HTTPException:
        raise
    except Exception as exc:
        logger.warning("Example generation unavailable (%s)", type(exc).__name__)
        raise HTTPException(503, detail={
            "code": "EXAMPLES_UNAVAILABLE", "message": "暂时无法生成例句，仍可继续评分。",
        }) from None
