# 05 — attendance-index

Estimate: ~20 changed lines

## Scope
Index `attendance_log(participant_id)` so the `checkedInAt` subquery uses an index.

## Spec

| File | Change |
|---|---|
| backend/src/alembic/versions/<new>_index_attendance_participant.py | New revision, `down_revision = "b4c5d6e7f8a9"` (current single head), creating index `ix_attendance_log_participant_id` on `attendance_log(participant_id)`; drop it in `downgrade`. |
| backend/src/schema/orm.py | `AttendanceLog.__table_args__`: add matching `sqlalchemy.Index("ix_attendance_log_participant_id", "participant_id")` so the model matches the schema. |

## Verify
- `uv run ruff format --check src/`
- `uv run ruff check src/`
- `uv run mypy src/`
- `alembic upgrade head` from `backend/src` → single head, index exists (`EXPLAIN QUERY PLAN` on `list_participants` uses `ix_attendance_log_participant_id`).
