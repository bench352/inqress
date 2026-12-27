# 08 — apscheduler-setup

Estimate: ~70 changed lines

## Scope
Add one shared APScheduler 3.x background scheduler, started and stopped by the app lifespan.

## Spec

| File | Change |
|---|---|
| `backend/pyproject.toml` | Add `apscheduler==3.11.4` to `dependencies`. |
| `backend/uv.lock` | Lock entry for APScheduler 3.11.4. |
| `backend/src/service/scheduler.py` | New module: module-level `BackgroundScheduler` with `ThreadPoolExecutor(max_workers=4)`, `MemoryJobStore`, `job_defaults={"coalesce": True, "misfire_grace_time": 60, "max_instances": 1}`. Expose `start()`, `shutdown(wait=False)`, `add_job(...)` and `remove_job(...)` over the instance. |
| `backend/src/main.py` | In `lifespan`: `service.scheduler.start()` before `yield`; `service.scheduler.shutdown(wait=False)` in `finally`. |

## Verify
- `uv run ruff format --check src/`
- `uv run ruff check src/`
- `uv run mypy src/`
- Start the app → scheduler thread runs, startup log shows it, no non-daemon executor threads block exit.
- Send SIGTERM → process exits promptly after `shutdown(wait=False)`.

## Verified
- `uv run ruff format src/` (53 unchanged), `ruff check src/` All checks passed, `mypy src/` Success 53 files.
- Container rebuilt healthy after the pyproject/uv.lock change; startup log shows `apscheduler.scheduler:Scheduler started` and `service.scheduler:Background scheduler started`, then `Application startup complete`.
- Browser: event detail renders "Caps Test Event", no console errors, `/api/health` and `/api/events` return 200.
- SIGTERM: a throwaway uvicorn on port 8001 in the container started, then `kill -TERM` exited in **0.215s** (rc -15); log shows `Scheduler has been shut down` → `Background scheduler stopped` → `Application shutdown complete`. No executor threads block exit (no jobs scheduled yet).

Ruling: `remove_job` swallows `JobLookupError` so unschedule/shutdown is idempotent when a job is absent. APScheduler 3.x ships no `py.typed`, so its imports carry `# type: ignore[import-untyped]` per the codebase convention (ticket.py). `add_job` passes `args`/`kwargs`/`**trigger_args` through for the interval (09) and date (10) jobs.

PR: #84
