import asyncio

import simplemma

from fastapi import APIRouter, BackgroundTasks, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import bindparam, text
from sqlalchemy.exc import SQLAlchemyError

from infra import chat
from infra.pg.pg import PGSessionDep
from v1.study.examples import after_add
from v1.auth.session import StudentUser
from v1.reading_tasks.common_router import ResourceId
from v1.reading_tasks.deps import ReadingTaskQuerySvcDep

router = APIRouter()


class Lookup(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    word: str = Field(max_length=128, pattern=r"^[a-zA-Z]+(?:['’-][a-zA-Z]+)*$")


class AddSense(BaseModel):
    model_config = ConfigDict(extra="forbid")
    defId: int = Field(strict=True, gt=0, le=2**63 - 1)


class BilingualText(BaseModel):
    src: str
    target: str


class Definition(BaseModel):
    defId: int
    inLearning: bool
    definition: BilingualText
    examples: list[BilingualText] = Field(default_factory=list)


class Sense(BaseModel):
    partOfSpeech: str
    definitions: list[Definition] = Field(default_factory=list)


class Phonetic(BaseModel):
    bre: str
    ame: str


class Entry(BaseModel):
    word: str
    phoneticSymbol: Phonetic
    senses: list[Sense]


class LookupResult(Entry):
    lemmaEntry: Entry | None = None


def lemmatize(word: str) -> str:
    return simplemma.lemmatize(word, lang="en")


LOOKUP = text("""
    SELECT w.spelling, w.phonetic_bre, w.phonetic_ame, p.pose_id, p.part_of_speech,
           d.def_id, d.def_src, d.def_tgt, c.id IS NOT NULL AS in_learning, e.ex_src, e.ex_tgt
    FROM words w LEFT JOIN word_poses p ON p.word_id = w.word_id
    LEFT JOIN definitions d ON d.word_pos_id = p.pose_id
    LEFT JOIN learning_cards c ON c.student_id = :student AND c.sense_id = d.def_id
    LEFT JOIN examples e ON e.def_id = d.def_id
    WHERE w.spelling IN :spellings
    ORDER BY p.pose_id, d.def_id, e.exp_id
""").bindparams(bindparam("spellings", expanding=True))

COUNT_LOOKUP = text("""
    INSERT INTO reading_stats (student_id, task_id, lookup_count)
    VALUES (:student, :task, 1)
    ON CONFLICT (student_id, task_id) DO UPDATE
    SET lookup_count = reading_stats.lookup_count + 1, updated_at = CURRENT_TIMESTAMP
""")

# Only a newly inserted card feeds the counter, including under concurrent requests.
ADD = text("""
    WITH target AS (
        SELECT d.def_id, w.spelling FROM definitions d
        JOIN word_poses p ON p.pose_id = d.word_pos_id
        JOIN words w ON w.word_id = p.word_id WHERE d.def_id = :sense
    ), created AS (
        INSERT INTO learning_cards
            (student_id, sense_id, target_word, source_article_id, source_task_id)
        SELECT :student, def_id, spelling, :article, :task FROM target
        ON CONFLICT (student_id, sense_id) DO NOTHING
        RETURNING student_id, source_task_id
    ), counted AS (
        INSERT INTO reading_stats (student_id, task_id, new_sense_count)
        SELECT student_id, source_task_id, 1 FROM created
        ON CONFLICT (student_id, task_id) DO UPDATE
        SET new_sense_count = reading_stats.new_sense_count + 1, updated_at = CURRENT_TIMESTAMP
    )
    SELECT EXISTS (SELECT 1 FROM target), EXISTS (SELECT 1 FROM created)
""")


def group_entry(rows) -> LookupResult | None:
    if not rows:
        return None
    first = rows[0]
    groups: dict[int, Sense] = {}
    definitions: dict[int, Definition] = {}
    for row in rows:
        if row.pose_id is None:
            continue
        if row.pose_id not in groups:
            groups[row.pose_id] = Sense(partOfSpeech=row.part_of_speech or "")
        if row.def_id is None:
            continue
        if row.def_id not in definitions:
            item = Definition(
                defId=row.def_id,
                inLearning=row.in_learning,
                definition=BilingualText(src=row.def_src or "", target=row.def_tgt or ""),
            )
            definitions[row.def_id] = item
            groups[row.pose_id].definitions.append(item)
        if row.ex_src:
            definitions[row.def_id].examples.append(BilingualText(
                src=row.ex_src, target=row.ex_tgt or "",
            ))
    return LookupResult(
        word=first.spelling,
        phoneticSymbol=Phonetic(bre=first.phonetic_bre or "", ame=first.phonetic_ame or ""),
        senses=list(groups.values()),
    )


def unavailable() -> HTTPException:
    return HTTPException(503, detail={"code": "DICTIONARY_UNAVAILABLE", "message": "词典暂时不可用"})


@router.post("/{task_id}:lookupWord", response_model_exclude_none=True)
async def lookup_word(
    class_id: ResourceId, task_id: ResourceId, body: Lookup,
    user: StudentUser, service: ReadingTaskQuerySvcDep, session: PGSessionDep,
) -> LookupResult | None:
    try:
        await service.published(class_id, task_id, user)
        lemma = await asyncio.to_thread(lemmatize, body.word)
        spellings = [body.word]
        if lemma and lemma != body.word:
            spellings.append(lemma)
        rows = (await session.execute(LOOKUP, {
            "spellings": spellings, "student": user.user_id,
        })).all()
        # Keep the exact spelling at the top level even if the lemma sorts first.
        exact = group_entry([row for row in rows if row.spelling == body.word])
        base = group_entry([row for row in rows if row.spelling != body.word])
        if exact:
            exact.lemmaEntry = base
        await session.execute(COUNT_LOOKUP, {"student": user.user_id, "task": task_id})
        await session.commit()
        return exact or base
    except (SQLAlchemyError, OSError) as exc:
        raise unavailable() from exc


@router.post("/{task_id}:addToLearning", status_code=204)
async def add_to_learning(
    class_id: ResourceId, task_id: ResourceId, body: AddSense,
    user: StudentUser, service: ReadingTaskQuerySvcDep, session: PGSessionDep,
    request: Request, background: BackgroundTasks,
) -> Response:
    try:
        task, _ = await service.published(class_id, task_id, user)
        result = await session.execute(ADD, {
            "student": user.user_id, "task": task_id, "article": task.article_id, "sense": body.defId,
        })
        found, created = result.one()
        if not found:
            raise HTTPException(404, detail={"code": "DEFINITION_NOT_FOUND", "message": "释义不存在"})
        await session.commit()
        if created and chat.configured():
            state = request.app.state
            background.add_task(after_add, state.pg_engine, state.redis, user.user_id, body.defId)
        return Response(status_code=204)
    except (SQLAlchemyError, OSError) as exc:
        raise unavailable() from exc
