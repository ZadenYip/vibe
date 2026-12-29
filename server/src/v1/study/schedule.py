from datetime import UTC, datetime

from fsrs import Card, Rating, Scheduler, State

scheduler = Scheduler()


def schedule(row, rating: int, now: datetime) -> dict:
    if row.state == 0:
        card = Card(card_id=row.id, due=now)
    else:
        card = Card(
            card_id=row.id, state=State(row.state),
            step=None if row.state == State.Review else row.learning_steps,
            difficulty=row.difficulty, stability=row.stability,
            due=row.due.astimezone(UTC), last_review=row.last_review.astimezone(UTC),
        )
    updated, _ = scheduler.review_card(card, Rating(rating), review_datetime=now)
    return {
        "difficulty": updated.difficulty, "stability": updated.stability,
        "state": updated.state.value, "queue": 2 if updated.state == State.Review else 1,
        "step": updated.step or 0, "days": (updated.due - now).days, "due": updated.due,
        "lapse": int(row.state == State.Review and rating == Rating.Again),
    }
