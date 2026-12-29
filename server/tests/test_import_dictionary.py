import json
from pathlib import Path
from unittest.mock import MagicMock

import pytest
from sqlalchemy import create_engine

from scripts import import_dictionary as importer
from scripts.import_dictionary import batches, database_row, records
from v1.reading_tasks.learning import LOOKUP, group_entry


def test_maps_each_source_record_to_database_columns():
    assert database_row({"type": 0, "wordId": 1, "spelling": "read", "entryVersion": 1,
                         "createdAt": 10, "updatedAt": 11}) == (1, "read", 1, None, None, 10, 11)
    assert database_row({"type": 1, "poseId": 2, "wordId": 1,
                         "createdAt": 10, "updatedAt": 11}) == (2, 1, None, 10, 11)
    assert database_row({"type": 2, "defId": 3, "wordPosId": 2,
                         "createdAt": 10, "updatedAt": 11}) == (3, 2, None, None, 10, 11)
    assert database_row({"type": 3, "expId": 4, "defId": 3, "exSrc": "Read.",
                         "createdAt": 10, "updatedAt": 11}) == (4, 3, "Read.", None, 10, 11)


def test_streams_json_lines_and_reports_malformed_line(tmp_path):
    path = tmp_path / "dictionary.jsonl"
    path.write_text('{"type":0}\nnot-json\n', encoding="utf-8")
    iterator = records(path)
    assert next(iterator) == {"type": 0}
    with pytest.raises(ValueError, match="line 2"):
        next(iterator)


def test_batches_are_bounded_and_keep_trailing_rows():
    assert list(batches(range(5), 2)) == [[0, 1], [2, 3], [4]]


@pytest.fixture
def sample():
    return [
        {"type": 0, "wordId": 1, "spelling": "RN", "entryVersion": 1},
        {"type": 1, "poseId": 2, "wordId": 1},
        {"type": 2, "defId": 3, "wordPosId": 2},
        {"type": 3, "expId": 4, "defId": 3, "exSrc": "An RN."},
    ]


def write_file(tmp_path, rows):
    path = tmp_path / "dictionary.jsonl"
    path.write_text("".join(json.dumps(dict(createdAt=1, updatedAt=2, **row)) + "\n"
                            for row in rows), encoding="utf-8")
    return path


@pytest.mark.parametrize("index,change,match", [
    (0, {"type": False}, "Unsupported"),
    (0, {"wordId": 2**53}, "Invalid wordId"),
    (0, {"entryVersion": 2**31}, "Invalid entryVersion"),
    (0, {"spelling": None}, "Invalid spelling"),
    (1, {"wordId": 9}, "Unknown wordId"),
    (1, {"type": 2}, "consecutive groups"),
    (2, {"wordPosId": 9}, "Unknown wordPosId"),
    (2, {"defId": True}, "Invalid defId"),
    (3, {"defId": 9}, "Unknown defId"),
    (3, {"exSrc": "a\x00b"}, "Invalid exSrc"),
])
def test_bad_source_reports_line(tmp_path, sample, index, change, match):
    sample[index].update(change)
    with pytest.raises(ValueError, match=f"{match}.*line {index + 1}"):
        importer.process_file(write_file(tmp_path, sample))


@pytest.mark.parametrize("field,value,match", [
    ("wordId", 2, "Duplicate spelling"), ("spelling", "nurse", "Duplicate wordId"),
])
def test_duplicate_word(tmp_path, sample, field, value, match):
    sample.insert(1, {**sample[0], field: value})
    with pytest.raises(ValueError, match=match):
        importer.process_file(write_file(tmp_path, sample))


def test_check_only_never_connects(monkeypatch, tmp_path, sample, capsys):
    path = write_file(tmp_path, sample)
    monkeypatch.setattr("sys.argv", ["import_dictionary.py", str(path), "--check-only"])
    monkeypatch.setenv("DATABASE_URL", "unused")
    monkeypatch.setattr(importer.psycopg, "connect", lambda *args: pytest.fail("unexpected connection"))
    importer.main()
    assert "checked {0: 1, 1: 1, 2: 1, 3: 1}" in capsys.readouterr().out


@pytest.mark.parametrize("dry_run", [True, False])
def test_flush_parent_before_full_child_batch(monkeypatch, tmp_path, sample, dry_run):
    connect = MagicMock()
    monkeypatch.setattr(importer.psycopg, "connect", connect)
    connection = connect.return_value.__enter__.return_value
    cursor = connection.cursor.return_value.__enter__.return_value
    rows = [sample[0], *[dict(sample[1], poseId=i + 1) for i in range(1001)], *sample[2:]]
    counts = importer.import_dictionary(write_file(tmp_path, rows), "unused", dry_run)
    assert counts == {0: 1, 1: 1001, 2: 1, 3: 1}
    assert [(call.args[0].split()[2], len(call.args[1])) for call in cursor.executemany.call_args_list] == [
        ("words", 1), ("word_poses", 1000), ("word_poses", 1), ("definitions", 1), ("examples", 1),
    ]
    assert connection.rollback.call_count == int(dry_run)
    assert connection.commit.call_count == int(not dry_run)


def test_import_to_lookup_keeps_rn_examples_with_their_sense(tmp_path):
    # Synthetic text, with the RN IDs from the source. Reverse the input within each group.
    path = write_file(tmp_path, [
        {"type": 0, "wordId": 1, "spelling": "RN", "entryVersion": 1},
        {"type": 1, "wordId": 1, "poseId": 1, "partOfSpeech": "noun"},
        {"type": 2, "wordPosId": 1, "defId": 2, "defTgt": "英国皇家海军"},
        {"type": 2, "wordPosId": 1, "defId": 1, "defTgt": "注册护士"},
        {"type": 3, "defId": 2, "expId": 3, "exSrc": "Navy"},
        {"type": 3, "defId": 1, "expId": 2, "exSrc": "Nurse B"},
        {"type": 3, "defId": 1, "expId": 1, "exSrc": "Nurse A"},
    ])
    schema = Path(__file__).resolve().parents[2] / "docker/pg/init-scripts/001_learning.sql"
    dictionary_ddl = schema.read_text(encoding="utf-8").split("CREATE TABLE IF NOT EXISTS learning_cards")[0]
    with create_engine("sqlite://").begin() as db:
        db.connection.executescript("PRAGMA foreign_keys = ON;\n" + dictionary_ddl)

        class SQLiteCursor:
            def executemany(self, sql, rows):
                db.exec_driver_sql(sql.replace("%s", "?"), rows)

        importer.process_file(path, SQLiteCursor())
        db.exec_driver_sql("CREATE TABLE learning_cards (id INTEGER PRIMARY KEY, student_id INT, sense_id INT)")
        entry = group_entry(db.execute(LOOKUP, {"spellings": ["RN"], "student": 1}).all())
    assert entry.word == "RN"
    assert len(entry.senses) == 1
    assert [(d.defId, d.definition.target, [e.src for e in d.examples])
            for d in entry.senses[0].definitions] == [
        (1, "注册护士", ["Nurse A", "Nurse B"]),
        (2, "英国皇家海军", ["Navy"]),
    ]
