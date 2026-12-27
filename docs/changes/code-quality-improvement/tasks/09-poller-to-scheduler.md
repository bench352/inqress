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
