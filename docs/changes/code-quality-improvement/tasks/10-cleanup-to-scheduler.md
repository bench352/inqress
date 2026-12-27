# 10 — cleanup-to-scheduler

Needs: 08
Estimate: ~30 changed lines

## Scope
Replace the three 30-minute `threading.Timer` cleanup sites with one-shot scheduler jobs.

## Spec

| File | Change |
|---|---|
| `backend/src/service/event_stream.py` | `EventStreamManager.store_result`: replace `threading.Timer(...)` with `service.scheduler.add_job(self._cleanup_result, "date", run_date=now+ttl, args=(result_id,), id=f"result-{result_id}")`; lazy expiry in `get_result` unchanged. |
| `backend/src/service/ticket.py` | `_store_ticket_zip`: replace `threading.Timer(...)` with `service.scheduler.add_job(_discard_ticket_zip, "date", run_date=now+_ZIP_TTL_MINUTES, args=(download_id,), id=f"zip-{download_id}")`. |
| `backend/src/service/spreadsheet.py` | `store_workbook`: replace `threading.Timer(...)` with `service.scheduler.add_job(_cleanup, "date", run_date=now+_CACHE_TTL, args=(task_id,), id=f"workbook-{task_id}")`; lazy expiry in `get_workbook` unchanged. |

## Verify
- `uv run ruff format --check src/`
- `uv run ruff check src/`
- `uv run mypy src/`
- Send SIGTERM within the TTL → exits promptly, no 30-minute wait.
- Run a bulk create and an export → no lingering timer threads; result/zip/cache still cleaned after TTL.
