# 37 — runtime-lifespan

Needs: 08
Estimate: ~90 changed lines

## Scope
Lifespan-driven runtime init/teardown and one aggregate include per router group; no import-time config or engine leaks.

## Spec

| File | Change |
|---|---|
| `backend/src/service/runtime.py` | New module: `start()` runs migrations, rate-limit warning, schedules the poller and starts the scheduler; `stop()` unschedules the poller, shuts down and joins the scheduler, disposes the engine and tears down stream managers; config read fresh, not at import. |
| `backend/src/service/db.py` | Add `dispose_engine()` calling `ENGINE.dispose()`; import-time `ENGINE` (:12) stays for services. |
| `backend/src/main.py` | - `lifespan` calls `service.runtime.start()` before `yield` and `service.runtime.stop()` in `finally`, replacing :40-57.<br>- Drop duplicate module config reads (:36, :62); read config once for `FastAPI(...)` docs flags and `__main__`.<br>- Build `public_router` and one `admin_router` with a single `dependencies=[Depends(api.auth.require_session)]` (:97-141), include each once. |

## Verify
- `uv run ruff format --check src/`
- `uv run ruff check src/`
- `uv run mypy src/`
- Start then SIGTERM → migrations, scheduler start, then scheduler joined and engine disposed with no errors.
- Each route still enforces the session cookie exactly where it did before; door link, health, companion and auth routes stay public.

## Verified
- Backend `uv run ruff format --check src/` (65 files), `uv run ruff check src/`, `uv run mypy src/` all pass.
- Container restart logs: `Running DB migrations` → `DB migrations completed!` → `Scheduler started` → `Background scheduler started` → `Added job "_poll_job" (id: data_source_poller)` → `Application startup complete.`.
- Container lifecycle script: `start()` leaves the scheduler running with the poller job registered; `stop()` stops the scheduler, unregisters `data_source_poller`, closes pooled connections via `ENGINE.dispose()` (SQLAlchemy `close` event fired), clears event/companion bus connections and sticky state, and enqueues the `None` close sentinel to open subscribers (9/9 checks pass).
- SIGTERM against a throwaway uvicorn on port 8001: exit `-15` in 0.115 s; log shows `Removed job data_source_poller` → `Scheduler has been shut down` → `Background scheduler stopped` → `Application shutdown complete`, no traceback.
- Auth boundary unchanged: unauthenticated `/api/events`, `/api/events/{id}/participants`, `/dataSources`, `/streams`, `/accentColor`, `/walkIn`, `POST /walkIn/{pid}/admit`, `/participants/{pid}/email/preview`, `/admin/events/{id}/companion/token`, `/phones/countryCodes` → 401; with session cookie → 200. Public `/api/health` 200, `/api/walkIn/{eventId}` 200, `/api/companion/session` (no body) 422, `/docs` 200, SPA `/` 200. OpenAPI lists 67 paths; all sub-resource routes are registered once.

## Ruling
- `main.py` keeps one module-level config read for the FastAPI docs flags and the `__main__` uvicorn call; the lifespan reads config fresh inside `service.runtime.start()` for the login rate-limit warning, so the duplicate read is gone.
- `StreamBus.shutdown()` ends open subscriber streams with the `None` sentinel and drops connections, sticky, pending and last-flush state for both managers.
- `stop()` order: unschedule poller → `scheduler.shutdown(wait=True)` (joins worker threads) → `db.dispose_engine()` → shut down the event and companion stream buses.

PR: #113
