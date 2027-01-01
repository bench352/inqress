# Research: SQLAlchemy session management for sync services

Verdict-first notes behind the check-in/session refactors in the working tree. Each claim cites the
primary source or repo location that owns it.

## Verdict

1. **Keep `service.db.get_session()` with direct `Session(ENGINE)`; do not add `sessionmaker` yet.**
   `sessionmaker` only centralises fixed `Session` configuration at module scope; this repo has one
   constructor (`service/db.py:29-39`) and no non-default `Session` options to centralise. If
   `expire_on_commit` or another option is needed later, change `db.py` internally to
   `Session = sessionmaker(ENGINE)` without changing callers.
2. **Public service functions own the transaction with `with service.db.get_session()`; helpers
   take a required `session: Session` (session last).** This matches SQLAlchemy's rule that the
   session lifecycle stays external to data-access functions and transactions stay short. The
   existing optional `session=None` helpers stay only where a caller already has a transaction
   (`insert_attendance`, `_kiosk_attributes`, `is_active_session`) — do not spread that pattern.
3. **FastAPI's per-request `Depends(get_session)` is not the project pattern.** FastAPI documents a
   `yield` dependency for one session per request, but this app also runs the same service layer
   from APScheduler and background tasks (not only HTTP), and its `AGENTS.md` makes routes and
   services sync by convention. Service functions are the transaction boundary; moving ownership
   to routes would require every service to accept a session and would hold a session open through
   response serialization.
4. **`emit_attendance` opens one explicit read session and passes it to its helpers.** Do not add an
   `is_active` flag to `SessionSummary`, and do not give `emit_attendance` an optional session. It
   needs both kiosk attributes and the current active-session check; one `with get_session()` read
   gets both, then closes before SSE sends.
5. **Planned shared helpers:** `resolve_session` and `ordered_sessions` live in
   `service/sessions.py`; attendance times live in `service/checkin.py` (which owns
   `AttendanceLog`), with an optional session filter for active-session callers. Use named ORM
   attributes, not tuple indexes, in all new helpers.

## Primary sources

- SQLAlchemy Session Basics, "When do I construct a Session..." — keep session lifecycle
  **separate and external** from data-access functions; keep transactions **short**; a web request
  commits at the end of writes and closes. The basic documented pattern is `with Session(engine)
  as session: ...`, which closes but does **not** commit; commit is explicit.
  https://docs.sqlalchemy.org/en/20/orm/session_basics.html#when-do-i-construct-a-session-when-do-i-commit-it-and-when-do-i-close-it
- SQLAlchemy Session Basics, "Using a sessionmaker" — `sessionmaker` is a module-level factory for
  `Session` objects with fixed configuration, analogous to `Engine`; it is optional.
  https://docs.sqlalchemy.org/en/20/orm/session_basics.html#using-a-sessionmaker
- SQLAlchemy Session Basics, "Is the Session thread-safe?" — a `Session` is mutable, stateful and
  represents one transaction; **session per thread / task**, with the context manager local to the
  top-level function. Do not share one `Session` across threads.
  https://docs.sqlalchemy.org/en/20/orm/session_basics.html#is-the-session-thread-safe-is-asyncsession-safe-to-share-in-concurrent-tasks
- SQLAlchemy Transactions and Connection Management — `with session.begin()` commits on success and
  rolls back on error; `Session.close()` rolls back any transaction not committed; `begin_nested()`
  uses SAVEPOINT for per-row duplicate handling.
  https://docs.sqlalchemy.org/en/20/orm/session_transaction.html
- FastAPI, "Dependencies with yield" — a `yield` dependency gives one session per request and runs
  cleanup after the response by default (`scope="request"`).
  https://fastapi.tiangolo.com/tutorial/dependencies/dependencies-with-yield/
- FastAPI, "SQL (Relational) Databases" — recommends the `SessionDep` `yield` dependency and
  `session.commit()` per route.
  https://fastapi.tiangolo.com/tutorial/sql-databases/
- Repo `AGENTS.md` — routes and services are sync by convention; APScheduler is the project
  scheduler; schema/API consistency rules.
- SQLite WAL — readers do not block the writer, but there is still one writer at a time.
  https://www.sqlite.org/wal.html

## Project conventions today

- `service/db.py:12` creates one `ENGINE` (`sqlite:///...`, `timeout=30`); `:15-21` sets
  `PRAGMA foreign_keys = ON` and `PRAGMA journal_mode=WAL`; `:29-39` is a custom context manager
  that creates `Session(ENGINE)`, **commits on success**, rolls back on exception, and closes in
  `finally`.
- Note the difference from SQLAlchemy's plain `with Session(engine)`: the built-in context manager
  only closes (and thus rolls back uncommitted work). All repo writes rely on `get_session()`'s
  commit-on-exit; do not introduce a bare `with Session(ENGINE)` for writes.
- Service functions open their own session at the public boundary: `sessions.list_sessions`
  (`service/sessions.py:99-101`), `sessions.set_active_session` (`:104-119`),
  `sessions.save_sessions` (`:122-196`), `checkin.delete_attendance` (`service/checkin.py:158-191`),
  `walk_in.admit` (`service/walk_in.py:393-442`), `participants.list_participants`
  (`service/participants.py:426-444`).
- Helpers that participate in a caller's transaction take a `Session`: `sessions.active_session`
  (`service/sessions.py:26-36`), `session_for_event` (`:43-54`), `checkin._query_kiosk_attributes`
  (`service/checkin.py:52-82`), `checkin._attendance_exists` (`:107-121`), and the optional-session
  helpers `_kiosk_attributes` (`:40-49`), `insert_attendance` (`:123-155`), and `is_active_session`
  (`service/sessions.py:57-72`).
- `insert_attendance` uses a SAVEPOINT (`service/checkin.py:149`) when given a caller session, so a
  duplicate rolls back only the insert; when `session=None` it opens its own transaction. This is
  the right exception to "session required": `walk_in.admit` must make the participant update and
  attendance insert atomic (`service/walk_in.py:416-435`).
- `scan_ticket` intentionally closes its write session before `insert_attendance` and
  `emit_attendance` (`service/checkin.py:405-420`; the comment at `:409` records this), matching
  the rule that notifications follow the commit.
- `delete_attendance` reads `deleted` and `active` inside the write session, then sends SSE after
  the block (`service/checkin.py:164-190`). `walk_in.admit` does the same for `emit_attendance` and
  `notify_participant_changed` (`service/walk_in.py:437-442`).

## `emit_attendance` session options

Current `emit_attendance` opens two extra sessions:
`_kiosk_attributes(event_id, participant_id)` with no session (`service/checkin.py:203`), and
`is_active_session(event_id, event_session_id)` with no session (`:218`).

- **Chosen: one explicit read in `emit_attendance`.**
  ```python
  with service.db.get_session() as session:
      attributes = _kiosk_attributes(event_id, participant_id, session=session)
      active = service.sessions.is_active_session(event_id, event_session_id, session=session)
  # send event_stream and, if active, companion_stream
  ```
  This follows SQLAlchemy's "session lifecycle external / short transaction" rule, matches the
  read-then-send shape of `delete_attendance`, and closes the read transaction before SSE work.
  `emit_attendance` contains no writes, so `get_session()`'s commit is a harmless read commit.
- **Rejected: `is_active` flag on `SessionSummary`.** The flag is query-context-specific and does
  not eliminate the second query for kiosk attributes; `SessionSummary` is also used by callers
  that never send SSE (`service/sessions.py:16-24`, `session_for_event`, `list_sessions`).
- **Rejected: optional `session` on `emit_attendance`.** Callers either have already closed their
  write session (`scan_ticket`) or would keep a write transaction open across SSE sends
  (`walk_in.admit`). `emit_attendance` should own its short read.

## Planned shared helpers

- **`resolve_session(event_id, session_id | None, session)` → `SessionSummary`** in
  `service/sessions.py`, next to `active_session` and `session_for_event`. It returns
  `session_for_event(...)` when `session_id is not None`, else `active_session(...)`. Replace the
  duplicated branches in `checkin.delete_attendance` (`service/checkin.py:165-169`) and
  `_lookup_participant_for_checkin` (`:619-621`), and use it in any new session-aware path.
  Keep it session-required; callers open `with get_session()`.
- **Ordered `EventSession` reader** in `service/sessions.py`, e.g.
  `ordered_sessions(event_id, session) -> list[schema.orm.EventSession]`, ordered by
  `position, id` (the order already used by `_list_response` at `service/sessions.py:75-97` and
  `participants._session_context` at `service/participants.py:329-365`). Reuse it in both places.
  Return ORM entities (or a dataclass with named fields), never raw column tuples, so callers use
  `row.id`, `row.name`, `row.date`, `row.is_active` instead of `row[0]`/`row[3]`
  (`participants.py:344,363`). `service.sessions` imports only `schema`, `service.db`,
  `service.errors`, so `participants.py` importing it is acyclic.
- **Attendance-time lookup** in `service/checkin.py`, e.g.
  `attendance_times(event_id, participant_ids, session, session_id=None) -> dict[uuid.UUID, dict[uuid.UUID, str]]`.
  Callers pass the active `session_id` when they need active-session times (`_conflict_participants`,
  which resolves it via `service.sessions.active_session_id`), or omit it to load every session's
  times for the participant payload (`participants._session_context`). Both paths then read the
  active-session time from the same map shape. `service/checkin.py` already owns `AttendanceLog`
  reads/writes (`_attendance_exists`, `insert_attendance`, `delete_attendance`);
  `service.participants` can import `service.checkin` without a cycle (`checkin` does not import
  `participants`; `walk_in` already imports both). If the import graph changes later, moving this
  read-only query to `service/sessions.py` is the fallback.

## Caveats

- **Commit-on-context-exit semantics:** `get_session()` commits at block exit
  (`service/db.py:32-37`). Code that must not commit (e.g. a read-only path or a preview) should be
  comfortable with a read transaction commit; if an operation must be rolled back without raising,
  raise or use a dedicated session. Never perform a write in a `with service.db.get_session()`
  block that later raises after the write, expecting partial state unless the exception aborts the
  whole block (rollback is per block).
- **Notifications and SSE after commit:** keep the existing pattern — commit the write session,
  then send SSE / queue email reads. `walk_in.admit` does this at `service/walk_in.py:437-442`;
  `delete_attendance` at `service/checkin.py:179-190`. Sending before commit lets a client
  refetch stale data or emits an event for a transaction that later rolls back.
- **SQLite WAL / short sessions:** WAL lets readers proceed during a write, but there is only one
  writer; `timeout=30` (`service/db.py:12`) absorbs brief contention. Keep write transactions
  short and do not hold a session open across SSE sends or network/email work. If
  `SQLITE_BUSY_SNAPSHOT` appears on the SELECT-then-write sync path, the existing memo's fallback
  is `BEGIN IMMEDIATE` for write sessions.
- **Expired objects after commit:** SQLAlchemy expires ORM objects on commit
  (Session Basics, "Opening and Closing a Session" note). Current services convert rows to
  dataclasses / Pydantic responses inside the `with` block; keep doing that and do not return ORM
  instances for use after the block.
- **One write session vs many short sessions:** group only operations that must be atomic in one
  `with get_session()` (e.g. `walk_in.admit`), then let subsequent reads/notifications open a
  fresh short session. Do not share a `Session` across threads or background tasks; `get_session()`
  creates one per call, which satisfies SQLAlchemy's session-per-thread rule.
