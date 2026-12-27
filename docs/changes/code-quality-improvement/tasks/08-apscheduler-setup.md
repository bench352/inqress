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
