# 03 — sqlite-wal

Estimate: ~15 changed lines

## Scope
Enable WAL and a 30s busy timeout so check-ins survive concurrent large syncs. No chunking.

## Spec

| File | Change |
|---|---|
| backend/src/service/db.py | - `create_engine(...)`: pass `connect_args={"timeout": 30}`.<br>- `_set_sqlite_pragma`: add `PRAGMA journal_mode=WAL` alongside `foreign_keys = ON`. |

## Verify
- `uv run ruff format --check src/`
- `uv run ruff check src/`
- `uv run mypy src/`
- Concurrent check-in during a large import/sync (`participants.py:542-717`, `data_source.py:426-483`) → check-in returns 200, not 500 BUSY_SNAPSHOT; if BUSY_SNAPSHOT appears, switch write sessions to `BEGIN IMMEDIATE`.
