# Research: code-quality-improvement approaches

Verdict-first notes behind the `code-quality-improvement` change. Each verdict cites the primary
source that owns it. Repo research (SSE coverage, router inventory, private calls) is
change-specific and lives in the task files, not here.

## APScheduler vs daemon timers

**Verdict: adopt APScheduler 3.11.4 project-wide; design around its non-daemon executor.**
3.11.4 is stable on Python 3.14; 4.x is alpha (4.0.0a6), not production-ready.
`BackgroundScheduler` runs one daemon scheduler thread plus a `ThreadPoolExecutor`
(default `max_workers=10`) whose workers are non-daemon and joined at interpreter exit.
So set a small executor (2–4 workers), `coalesce=True`, a `misfire_grace_time`,
`max_instances=1`, an in-memory jobstore, and lifespan `shutdown(wait=False)`. This deletes
the custom poller loop (~77 lines) and the three 30-minute `threading.Timer` sites, and ends
the per-result sleeping-thread accumulation. Preserve the poller's live-config semantics:
one interval job re-reads fresh config and runs `_is_due` per source.

- https://apscheduler.readthedocs.io/en/3.x/ (stable 3.x; executors, job stores, misfire/coalesce)
- https://pypi.org/project/APScheduler/ (3.11.4 stable; 4.0.0a6 alpha)
- https://docs.python.org/3/library/threading.html#thread-objects (daemon inheritance; exit
  waits for non-daemon threads — the original Timer bug)

## Async SSE vs raising AnyIO tokens

**Verdict: make only the two SSE generators async; keep all routes/services sync.**
`iterate_in_threadpool` holds a limiter token per `next()` (up to the 15s queue timeout), so
~40 streams exhaust AnyIO's default 40 tokens and stall every sync route and BackgroundTask.
Raising `total_tokens` only lifts the ceiling; each stream still pins an OS thread. An async
generator holds zero worker threads. The generators touch no DB; keep auth in sync
`Depends` (`check_event_exists`, `verify_companion_for_event`). Publishers stay sync and feed
an `asyncio.Queue` via `loop.call_soon_threadsafe`; unsubscribe in `finally`. FastAPI 0.136
ships native `fastapi.sse` (`EventSourceResponse`/`ServerSentEvent`); Starlette cancels the
generator on `http.disconnect`.

- https://anyio.readthedocs.io/en/stable/threads.html#adjusting-the-default-maximum-worker-thread-count
- https://fastapi.tiangolo.com/async/ (async def vs def; sync generators run in the threadpool)
- https://github.com/sysid/sse-starlette (async SSE pattern, disconnect handling)

## Spreadsheet bomb + SQLite

**Verdict: cap in `service/spreadsheet.py` only; WAL + timeout=30, no chunking.**
Upload and URL fetch both funnel through `parse_workbook`. For xlsx, sum
`zipfile.ZipFile.infolist()` `file_size` and reject past a cap before `load_workbook`, then
stream with `read_only=True` and a row cap, and `wb.close()`. CPython 3.14 `ZipExtFile`
truncates reads at the declared `file_size`, so a forged-small header cannot expand (it
truncates to a parse error); a forged-large header is caught by the sum cap. CSV bytes are
already capped by `max_upload_mb` (default 30MiB); add a row cap. Caps are config-driven
(`max_import_rows`, uncompressed = `max_upload_mb × multiplier`). For SQLite, WAL lets
readers run during the sync write and `connect_args={"timeout": 30}` absorbs brief contention;
chunking the batch transaction is unnecessary for single-admin load and would change semantics.
Watch for `SQLITE_BUSY_SNAPSHOT` on the deferred SELECT-then-write sync path; use
`BEGIN IMMEDIATE` for write sessions if it appears.

- https://docs.python.org/3/library/zipfile.html#zipfile.ZipInfo.file_size
- https://docs.python.org/3/library/sqlite3.html#sqlite3.connect (timeout)
- https://www.sqlite.org/wal.html (readers do not block the writer; single writer)
- https://openpyxl.readthedocs.io/en/stable/optimised.html (read_only streaming)
- https://owasp.org/www-community/attacks/Decompression_Bomb

## Correction carried into the change

The admin SSE heartbeat already sends `data={}` frames (`api/streams.py:29-34`); a code
comment records that comment frames broke the watchdog. The project-memory note about a
comment-frame heartbeat bug is stale — no heartbeat change is needed.