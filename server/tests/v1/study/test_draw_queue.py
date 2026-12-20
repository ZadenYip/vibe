"""Exercise the production draw query offline with a fixed UTC clock."""

import sqlite3
from datetime import UTC, datetime, timedelta

import pytest

from v1.study.router import DRAW, next_midnight


NOW = datetime(2026, 12, 31, 15, 30, tzinfo=UTC)


@pytest.fixture
def db():
    connection = sqlite3.connect(":memory:")
    connection.executescript("""
        CREATE TABLE learning_cards (
            id INTEGER PRIMARY KEY, student_id, queue, due, created_at,
            sense_id DEFAULT 1, target_word DEFAULT 'read', repetitions DEFAULT 0
        );
        CREATE TABLE definitions (def_id, word_pos_id, def_src, def_tgt);
        CREATE TABLE word_poses (pose_id, word_id, part_of_speech);
        CREATE TABLE words (word_id, phonetic_bre, phonetic_ame);
        CREATE TABLE examples (exp_id, def_id, ex_src, ex_tgt);
        INSERT INTO definitions VALUES (1, 1, 'interpret', NULL);
        INSERT INTO word_poses VALUES (1, 1, 'verb');
        INSERT INTO words VALUES (1, NULL, NULL);
    """)
    try:
        yield connection
    finally:
        connection.close()


def add(db, card_id, queue, due_minutes, created_minutes=-60, student=1):
    db.execute("""
        INSERT INTO learning_cards (id, student_id, queue, due, created_at)
        VALUES (?, ?, ?, ?, ?)
    """, (card_id, student, queue, (NOW + timedelta(minutes=due_minutes)).isoformat(),
          (NOW + timedelta(minutes=created_minutes)).isoformat()))


def draw_id(db, now=NOW, *, early=False):
    row = db.execute(DRAW.text, {
        "student": 1, "early": early,
        "now": now.isoformat(), "midnight": next_midnight(now).isoformat(),
    }).fetchone()
    return row[0] if row else None


def test_priority_and_ties_in_both_modes(db):
    add(db, 1, 1, 10)
    add(db, 2, 1, 5)
    add(db, 3, 1, 5)
    add(db, 4, 0, -50, created_minutes=-50)
    add(db, 5, 0, -10)
    add(db, 6, 0, -20)
    add(db, 7, 1, 0)
    add(db, 8, 2, -1)
    add(db, 9, 1, -1)
    add(db, 10, -1, -90)
    add(db, 11, 1, -90, student=2)

    for card_id in (8, 9, 7, 5, 6, 4, 2, 3, 1):
        assert draw_id(db) == card_id
        assert draw_id(db, early=True) == (card_id if card_id <= 3 else None)
        db.execute("DELETE FROM learning_cards WHERE id = ?", (card_id,))
    assert draw_id(db) is None
    assert draw_id(db, early=True) is None


def test_midnight_in_east_eight_and_future_reviews(db):
    add(db, 1, 1, 30)  # exactly midnight
    add(db, 2, 1, 31)
    add(db, 3, 2, 5)   # a future review, even though due today
    assert draw_id(db) is None
    assert draw_id(db, early=True) is None
    assert draw_id(db, NOW + timedelta(minutes=5)) == 3
    db.execute("DELETE FROM learning_cards WHERE id = 3")

    midnight = next_midnight(NOW)
    assert draw_id(db, midnight - timedelta(milliseconds=1)) is None
    assert draw_id(db, midnight) == 1
    assert draw_id(db, midnight, early=True) is None
    db.execute("DELETE FROM learning_cards WHERE id = 1")
    assert draw_id(db, midnight) == draw_id(db, midnight, early=True) == 2


def test_same_day_learning_repeats_until_graduation(db):
    add(db, 1, 1, 5)
    assert draw_id(db) == 1
    add(db, 2, 0, 0)
    assert draw_id(db) == 2
    assert draw_id(db, early=True) is None
    db.execute("UPDATE learning_cards SET queue = 1, due = ? WHERE id = 2",
               ((NOW + timedelta(minutes=1)).isoformat(),))
    assert draw_id(db) == 2
    db.execute("UPDATE learning_cards SET queue = 2 WHERE id = 2")
    assert draw_id(db) == 1
