# 09 — poller-to-scheduler

Needs: 08
Estimate: ~60 changed lines

## Scope
Replace the custom data-source poller thread with one interval job on the shared scheduler.

## Spec

| File | Change |
|---|---|
| `backend/src/service/data_source.py` | - Delete `_poll_loop`, `start_poller`, `_WAIT_SLICE_SECONDS` and the `threading`/`time` imports.<br>- Replace with `_poll_job()`: re-read `config.get_config(fresh=True).app.data_source_poll_minutes`, then run `_poll_once()` (its `_is_due` filter at ~:728/:752-756 is unchanged).<br>- Expose `schedule_poller()` registering one interval job at `minutes * 60` with `id="data_source_poller"`, and `unschedule_poller()` removing it. |
| `backend/src/main.py` | In `lifespan`: call `service.data_source.schedule_poller()` after `service.scheduler.start()`; replace `poller_stop.set()` with `service.data_source.unschedule_poller()`. |

## Verify
- `uv run ruff format --check src/`
- `uv run ruff check src/`
- `uv run mypy src/`
- Set `app.data_source_poll_minutes` → next job tick reads the new interval without a restart.
- Active source past its due window → one sync per poll tick; not-yet-due source skipped.

## Verified
- `ruff format --check` / `ruff check` / `mypy` pass (53 files).
- Browser: created an activated data source pointing at a local CSV; with no manual `/sync`, a scheduler tick logged `Data source poll: 1 source(s) due` → `synced` and advanced `lastAttempt` 13:53:31 → 13:55:09. The scheduler drives real syncs.
- In-container: edited `data_source_poll_minutes` 1 → 2, ran one `_poll_job()`; the re-armed job interval read 60s → 120s without a restart.
- In-container: a backdated (due) source synced once per `_poll_once()`; an immediate second call skipped it (not-yet-due).

## Ruling
`_poll_job` self-reschedules each tick via `scheduler.add_job(replace_existing=True)` at the freshly-read interval — APScheduler interval triggers are fixed at registration, so a dynamic config interval requires re-arm; this satisfies "next tick reads the new interval without a restart". `_poll_once` already re-reads fresh config for the due-window cutoff, so the window matches the cadence. Kept the small `add_job` duplication between `schedule_poller` (logs once at startup) and the silent `_poll_job` re-arm (avoids per-tick log noise). `remove_job` is idempotent (swallows `JobLookupError`).

PR: #85
