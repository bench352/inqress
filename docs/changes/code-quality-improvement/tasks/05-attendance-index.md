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

## Verified
- ruff format/check + mypy: pass (52 files).
- New revision `31fd974c2666` (down_revision `b4c5d6e7f8a9`), single head. `EXPLAIN QUERY PLAN` on the compiled `list_participants` select shows `SEARCH attendance_log USING INDEX ix_attendance_log_participant_id (participant_id=?)` for the `checkedInAt` correlated subquery.
- Browser: GET /participants → 200, 5602 rows, Ada Lovelace `checkedInAt` populated through the indexed subquery.
- Ruling: alembic resolves the DB via `env.py` `parents[2]/data/inqress.db`, so migrations must run inside the container (`/app/src`), not the host. Compose Watch applied the empty generated skeleton before the filled `upgrade()` synced, stamping the head without the index; re-ran `alembic stamp b4c5d6e7f8a9 && alembic upgrade head` in the container to execute the real migration. The revision file itself is correct.

PR: #81
