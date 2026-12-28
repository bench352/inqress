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

## Measured finding — verify deferred to after task 06

db.py change implemented as specified; `ruff format --check` / `ruff check` / `mypy` pass; container pragmas confirmed `journal_mode=wal`, `busy_timeout=30000`, `foreign_keys=1`.

Browser verify (5000-row CSV import, event in TEST mode):
- Check-in during the QR phase (per-participant short transactions) → **200**. Pass.
- Check-in during the import row phase → **500** `sqlite3.OperationalError: database is locked` after the 30s busy timeout. Fail.

Root cause: `apply_participant_rows` opens ONE `get_session()` (participants.py:542) around the whole row loop (570+), committing only at the end. Per-row PASETO (683) and the per-row rebuilt `by_id` dict (581-585, the O(n²) matching task 06 fixes) run inside that single write transaction, so the WAL write lock is held ~60s for 5000 rows. WAL allows one writer; a concurrent check-in INSERT waits past 30s. The error is plain lock-wait, NOT BUSY_SNAPSHOT, so the spec's `BEGIN IMMEDIATE` contingency does not apply.

The specified solution (WAL + timeout=30, "No chunking", db.py only) cannot make a >30s single-write-transaction import coexist with concurrent check-in writes. Real fixes (periodic commit/chunking, or moving PASETO out of the tx, or task 06 speeding the import) are outside this task's stated scope.

Ruling: user chose to keep WAL+30s and re-verify the large-import concurrent check-in after task 06 (matching-perf) removes the O(n²) per-row work slowing the import. db.py change committed as specified; README box stays unticked until that re-verify passes. Proceeding with task 04+.

PR: #79
