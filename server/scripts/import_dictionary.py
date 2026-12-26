"""Import the four record types emitted by the EnLangMemo dictionary ETL."""

from __future__ import annotations

import argparse
import json
import os
from collections.abc import Iterable, Iterator
from itertools import groupby
from pathlib import Path
from typing import LiteralString

import psycopg


DEFAULT_FILE = Path(__file__).resolve().parents[2] / "tmp" / "dictionary.jsonl"
BATCH_SIZE = 1000
MAX_SAFE_ID = 2**53 - 1
ID_FIELDS = ("wordId", "poseId", "defId", "expId")
PARENT_FIELDS = (None, "wordId", "wordPosId", "defId")
TEXT_FIELDS = (("spelling", "phoneticBre", "phoneticAme"), ("partOfSpeech",),
               ("defSrc", "defTgt"), ("exSrc", "exTgt"))


def records(path: Path) -> Iterator[dict]:
    with path.open("r", encoding="utf-8") as source:
        for line_number, line in enumerate(source, 1):
            try:
                value = json.loads(line)
            except json.JSONDecodeError as exc:
                raise ValueError(f"Invalid JSON at line {line_number}") from exc
            if (not isinstance(value, dict) or type(value.get("type")) is not int
                    or value["type"] not in range(4)):
                raise ValueError(f"Unsupported dictionary record at line {line_number}")
            yield value


def database_row(item: dict) -> tuple:
    kind = item["type"]
    common = (item["createdAt"], item["updatedAt"])
    if kind == 0:
        return (item["wordId"], item["spelling"], item["entryVersion"], item.get("phoneticBre"), item.get("phoneticAme"), *common)
    if kind == 1:
        return (item["poseId"], item["wordId"], item.get("partOfSpeech"), *common)
    if kind == 2:
        return (item["defId"], item["wordPosId"], item.get("defSrc"), item.get("defTgt"), *common)
    if kind == 3:
        return (item["expId"], item["defId"], item["exSrc"], item.get("exTgt"), *common)
    raise ValueError(f"Unsupported dictionary record type: {kind!r}")


def batches(values: Iterable[tuple], size: int = BATCH_SIZE) -> Iterator[list[tuple]]:
    batch: list[tuple] = []
    for value in values:
        batch.append(value)
        if len(batch) == size:
            yield batch
            batch = []
    if batch:
        yield batch


def validate_fields(item: dict, line: int) -> None:
    kind = item["type"]
    for field in (ID_FIELDS[kind], PARENT_FIELDS[kind]):
        if field is not None:
            value = item.get(field)
            if type(value) is not int or not 1 <= value <= MAX_SAFE_ID:
                raise ValueError(f"Invalid {field} at line {line}: expected a positive JS-safe integer")
    integers = ("createdAt", "updatedAt")
    if kind == 0:
        integers += ("entryVersion",)
    for field in integers:
        value = item.get(field)
        limit = 2**31 if field == "entryVersion" else 2**63
        if type(value) is not int or not -limit <= value < limit:
            raise ValueError(f"Invalid {field} at line {line}")
    for field in TEXT_FIELDS[kind]:
        value = item.get(field)
        if value is None and field not in ("spelling", "exSrc"):
            continue
        if not isinstance(value, str) or "\x00" in value:
            raise ValueError(f"Invalid {field} at line {line}")


def checked_rows(path: Path) -> Iterator[tuple[int, tuple]]:
    # Each type references only the preceding group. Discard older indexes.
    previous = -1
    ids: set[int] = set()
    parents: set[int] = set()
    spellings: set[str] = set()
    for line, item in enumerate(records(path), 1):
        kind = item["type"]
        if kind != previous:
            if kind != previous + 1:
                raise ValueError(f"Expected consecutive groups 0, 1, 2, 3 at line {line}")
            previous = kind
            parents, ids = ids, set()
            if kind == 1:
                spellings.clear()
        validate_fields(item, line)
        key = item[ID_FIELDS[kind]]
        if key in ids:
            raise ValueError(f"Duplicate {ID_FIELDS[kind]} {key} at line {line}")
        ids.add(key)
        parent = PARENT_FIELDS[kind]
        if parent is not None and item[parent] not in parents:
            raise ValueError(f"Unknown {parent} {item[parent]} at line {line}")
        if kind == 0:
            if item["spelling"] in spellings:
                raise ValueError(f"Duplicate spelling at line {line}")
            spellings.add(item["spelling"])
        yield kind, database_row(item)
    if previous == -1:
        raise ValueError("Empty dictionary file")


STATEMENTS: dict[int, LiteralString] = {
    0: """INSERT INTO words
        (word_id, spelling, entry_version, phonetic_bre, phonetic_ame, created_at, updated_at)
        VALUES (%s, %s, %s, %s, %s, %s, %s)
        ON CONFLICT (word_id) DO NOTHING""",
    1: """INSERT INTO word_poses
        (pose_id, word_id, part_of_speech, created_at, updated_at)
        VALUES (%s, %s, %s, %s, %s)
        ON CONFLICT (pose_id) DO NOTHING""",
    2: """INSERT INTO definitions
        (def_id, word_pos_id, def_src, def_tgt, created_at, updated_at)
        VALUES (%s, %s, %s, %s, %s, %s)
        ON CONFLICT (def_id) DO NOTHING""",
    3: """INSERT INTO examples
        (exp_id, def_id, ex_src, ex_tgt, created_at, updated_at)
        VALUES (%s, %s, %s, %s, %s, %s)
        ON CONFLICT (exp_id) DO NOTHING""",
}


def process_file(path: Path, cursor: psycopg.Cursor | None = None) -> dict[int, int]:
    counts = dict.fromkeys(range(4), 0)
    for kind, group in groupby(checked_rows(path), key=lambda pair: pair[0]):
        # Flush the final partial batch before inserting any child rows.
        for batch in batches(row for _, row in group):
            if cursor is not None:
                cursor.executemany(STATEMENTS[kind], batch)
            counts[kind] += len(batch)
    return counts


def import_dictionary(path: Path, dsn: str, dry_run: bool) -> dict[int, int]:
    with psycopg.connect(dsn) as connection:
        with connection.cursor() as cur:
            counts = process_file(path, cur)
        if dry_run:
            connection.rollback()
        else:
            connection.commit()
    return counts


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("file", nargs="?", type=Path, default=DEFAULT_FILE)
    parser.add_argument("--dsn", default=os.getenv("DATABASE_URL"))
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--check-only", action="store_true", help="Validate the file without connecting to PostgreSQL")
    mode.add_argument("--dry-run", action="store_true", help="Execute all inserts, then roll back")
    args = parser.parse_args()
    if args.check_only:
        print("checked", process_file(args.file))
        return
    if not args.dsn:
        raise SystemExit("Set DATABASE_URL or pass --dsn")
    if any(f"{placeholder}" in args.dsn for placeholder in ("USER", "PASSWORD", "HOST", "DATABASE")):
        raise SystemExit(
            "Replace USER, PASSWORD, HOST, and DATABASE with real connection values. "
            "For the local Compose database, use host 127.0.0.1 and port 5432."
        )
    counts = import_dictionary(args.file, args.dsn, args.dry_run)
    print("dry-run" if args.dry_run else "imported", counts)


if __name__ == "__main__":
    main()
