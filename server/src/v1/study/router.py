from datetime import UTC, date, datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, HTTPException, Path, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import column, func, select, table, text

from infra import chat
from infra.pg.pg import PGSessionDep
from v1.auth.session import StudentUser
from v1.study import examples
from v1.study.schedule import schedule

router = APIRouter(tags=["个人学习"])
router.include_router(examples.router)
EAST_EIGHT = timezone(timedelta(hours=8))
cards = table("learning_cards", column("student_id"), column("queue"), column("due"))


class Overview(BaseModel):
    totalCount: int
    dueCount: int
    newCount: int
    earlyCount: int


def next_midnight(now: datetime) -> datetime:
    local = now.astimezone(EAST_EIGHT)
    tomorrow = local.date() + timedelta(days=1)
    return datetime.combine(tomorrow, datetime.min.time(), EAST_EIGHT).astimezone(UTC)


def categories(queue, due, now, midnight):
    # Use the same predicates for SQL expressions and fixed-time test cards.
    return {
        "dueCount": ((queue == 1) | (queue == 2)) & (due <= now),
        "newCount": queue == 0,
        "earlyCount": (queue == 1) & (due > now) & (due < midnight),
    }


@router.get("/study/overview")
async def overview(user: StudentUser, session: PGSessionDep) -> Overview:
    now = datetime.now(UTC)
    filters = categories(cards.c.queue, cards.c.due, now, next_midnight(now))
    query = select(
        func.count().label("totalCount"),
        *(func.count().filter(predicate).label(name) for name, predicate in filters.items()),
    ).select_from(cards).where(cards.c.student_id == user.user_id)
    result = await session.execute(query)
    return Overview.model_validate(result.mappings().one())


class StudyDay(BaseModel):
    date: date
    newSenseCount: int = 0
    reviewCount: int = 0
    durationMs: int = 0


class StudyStatistics(BaseModel):
    recentDays: list[StudyDay]
    studyDays: int
    reviewCount: int
    durationMs: int
    ratingCounts: tuple[int, int, int, int]


# A card contributes one creation event, regardless of how many ratings it has.
# The grand total (day IS NULL) includes activity before the seven-day window.
STATISTICS = text("""
    WITH owned AS (
        SELECT id, created_at FROM learning_cards WHERE student_id = :student
    ), events AS (
        SELECT created_at AS happened_at, NULL AS rating, 0 AS duration_ms FROM owned
        UNION ALL
        SELECT r.review_time, r.rating, r.duration_ms
        FROM review_logs r JOIN owned c ON c.id = r.card_id
    ), activity AS (
        SELECT CAST(happened_at AT TIME ZONE CAST(:offset AS interval) AS date) AS day,
               rating, duration_ms
        FROM events WHERE happened_at < :midnight
    )
    SELECT day, count(DISTINCT day) AS study_days,
           count(*) FILTER (WHERE rating IS NULL) AS new_senses,
           count(rating) AS reviews, coalesce(sum(duration_ms), 0) AS duration,
           count(*) FILTER (WHERE rating = 1) AS again,
           count(*) FILTER (WHERE rating = 2) AS hard,
           count(*) FILTER (WHERE rating = 3) AS good,
           count(*) FILTER (WHERE rating = 4) AS easy
    FROM activity
    GROUP BY GROUPING SETS ((day), ())
    HAVING GROUPING(day) = 1 OR day >= :start
    ORDER BY day NULLS LAST
""")


@router.get("/study/statistics")
async def statistics(user: StudentUser, session: PGSessionDep, response: Response) -> StudyStatistics:
    now = datetime.now(EAST_EIGHT)
    start = now.date() - timedelta(days=6)
    rows = (await session.exec(STATISTICS, params={
        "student": user.user_id, "offset": now.utcoffset(),
        "start": start, "midnight": next_midnight(now),
    })).all()
    total = rows[-1]
    week = (start + timedelta(days=i) for i in range(7))
    days = {day: StudyDay(date=day) for day in week}
    for row in rows[:-1]:
        days[row.day] = StudyDay(
            date=row.day, newSenseCount=row.new_senses, reviewCount=row.reviews, durationMs=row.duration,
        )
    response.headers["Cache-Control"] = "no-store"
    return StudyStatistics(
        recentDays=list(days.values()),
        studyDays=total.study_days, reviewCount=total.reviews, durationMs=total.duration,
        ratingCounts=(total.again, total.hard, total.good, total.easy),
    )


class ReviewEntry(BaseModel):
    reviewTime: datetime
    rating: int
    durationMs: int


class ReviewHistory(BaseModel):
    state: int
    reviewCount: int
    dueTime: datetime | None
    recentReviews: list[ReviewEntry]


@router.get("/study/cards/{card_id}/reviewHistory")
async def review_history(
    user: StudentUser, session: PGSessionDep, response: Response,
    card_id: int = Path(gt=0, le=2**63 - 1),
) -> ReviewHistory:
    # Read the schedule and its most recent ratings in one database snapshot.
    rows = (await session.exec(text("""
        SELECT c.state, c.repetitions, c.due, r.review_time, r.rating, r.duration_ms
        FROM learning_cards c
        LEFT JOIN review_logs r ON r.card_id = c.id
        WHERE c.student_id = :student AND c.id = :card AND c.queue >= 0
        ORDER BY r.review_time DESC, r.id DESC
        LIMIT 5
    """), params={"student": user.user_id, "card": card_id})).all()
    if not rows:
        raise HTTPException(404, detail={"code": "LEARNING_CARD_NOT_FOUND", "message": "卡片不可用"})
    response.headers["Cache-Control"] = "no-store"
    card = rows[0]
    return ReviewHistory(
        state=card.state, reviewCount=card.repetitions,
        dueTime=card.due if card.state != 0 else None,
        recentReviews=[
            ReviewEntry(reviewTime=row.review_time, rating=row.rating, durationMs=row.duration_ms)
            for row in rows if row.review_time is not None
        ],
    )


class Draw(BaseModel):
    model_config = ConfigDict(extra="forbid")
    mode: Literal["normal", "early"]


class Review(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    cardId: int = Field(gt=0, le=2**63 - 1)
    rating: int = Field(ge=1, le=4)
    durationMs: int = Field(ge=0, le=2**63 - 1)


# Normal draws exhaust today's queue. Legacy early requests only accept priority 2.
DRAW = text("""
    WITH candidate AS (
        SELECT id, sense_id, target_word, repetitions,
            CASE WHEN queue = 0 THEN 1 WHEN due <= :now THEN 0 ELSE 2 END AS priority
        FROM learning_cards
        WHERE student_id = :student AND (
            queue = 0 OR (queue IN (1, 2) AND due <= :now)
            OR (queue = 1 AND due > :now AND due < :midnight)
        )
        ORDER BY priority, CASE WHEN queue = 0 THEN created_at ELSE due END, id LIMIT 1
    )
    SELECT c.*, p.part_of_speech, d.def_src, d.def_tgt, w.phonetic_bre, w.phonetic_ame,
           e.ex_src, e.ex_tgt
    FROM candidate c JOIN definitions d ON d.def_id = c.sense_id
    JOIN word_poses p ON p.pose_id = d.word_pos_id
    JOIN words w ON w.word_id = p.word_id
    LEFT JOIN examples e ON e.def_id = c.sense_id
    WHERE NOT :early OR c.priority = 2 ORDER BY e.exp_id
""")


@router.post("/study:draw")
async def draw(body: Draw, user: StudentUser, session: PGSessionDep):
    now = datetime.now(UTC)
    rows = (await session.execute(DRAW, {
        "student": user.user_id, "now": now, "midnight": next_midnight(now),
        "early": body.mode == "early",
    })).all()
    if not rows:
        return {"card": None}
    card = rows[0]
    return {"card": {
        "cardId": card.id, "senseId": card.sense_id,
        "content": {
            "word": card.target_word,
            "phonetic": {"bre": card.phonetic_bre, "ame": card.phonetic_ame},
            "partOfSpeech": card.part_of_speech,
            "sourceDefinition": card.def_src, "targetDefinition": card.def_tgt,
            "generatedExamples": await examples.for_review(session, card),
            "canGenerate": chat.configured() and bool(card.def_src or card.def_tgt),
            "contexts": [{"text": row.ex_src, "translation": row.ex_tgt}
                         for row in rows if row.ex_src is not None],
        },
    }}


SAVE = text("""
    WITH changed AS (
        UPDATE learning_cards SET difficulty=:difficulty, stability=:stability,
            state=:state, queue=:queue, learning_steps=:step, scheduled_days=:days,
            last_review=:now, updated_at=:now, due=:due,
            repetitions=repetitions+1, lapses=lapses+:lapse
        WHERE student_id=:student AND id=:card
        RETURNING id, last_review, scheduled_days, difficulty, stability, learning_steps, state
    )
    INSERT INTO review_logs (card_id, review_time, scheduled_days, difficulty, stability,
                             learning_steps, state, rating, duration_ms)
    SELECT changed.*, :rating, :duration FROM changed
""")


@router.post("/study:review", status_code=204)
async def review(body: Review, user: StudentUser, session: PGSessionDep) -> Response:
    params = {"student": user.user_id, "card": body.cardId}
    card = (await session.execute(text("""
        SELECT id, state, learning_steps, difficulty, stability, due, last_review
        FROM learning_cards WHERE student_id=:student AND id=:card AND queue >= 0
    """), params)).one_or_none()
    if card is None:
        raise HTTPException(404, detail={"code": "LEARNING_CARD_NOT_FOUND", "message": "卡片不可用"})
    now = datetime.now(UTC)
    await session.execute(SAVE, {
        **params, **schedule(card, body.rating, now), "now": now,
        "rating": body.rating, "duration": body.durationMs,
    })
    await session.commit()
    return Response(status_code=204)
