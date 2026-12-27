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
