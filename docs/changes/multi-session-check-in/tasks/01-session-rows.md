# 01 — session rows

Estimate: ~220 changed lines

## Scope

Store one session per event and admit guests into it, so current check-in still works.

## Spec

| Area | Change |
|---|---|
| Schema | Add the `event_session` table. Point each attendance row at a session. Replace the event-participant unique key with a session-participant key. |
| Migration | Chain one revision from `a5d8f3c1e6b2`. Backfill one Admission session from `event.date` and attach current attendance. Keep `event.date`. Do not add a second Alembic head. |
| Check-in | Write the active session on every admit path. A second row in that session is refused. |
| Event create | A new event creates the Admission session from the submitted date and still stores `event.date`. |
| Date save | A date save updates that single session until task 04 replaces the date field. |

## Verify

- `cd backend && uv run ruff format --check src/ && uv run ruff check src/ && uv run mypy src/`
- Open an existing event → guests and the current check-in remain, on one Admission session.
- Admit a guest → one attendance row on that session.
- Admit that guest again → the admit is refused.
