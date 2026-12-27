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

## Verified
- `uv run ruff format --check src/` (53 formatted), `ruff check src/` All checks passed, `mypy src/` Success 53 files.
- Browser (fresh event 70bfb993): bulk create → importResult 200 created:3 (store_result/get_result); spreadsheet preview+import → created:2 (store_workbook/get_workbook); export → download 200 application/zip 365486 bytes (store_ticket_zip/get_ticket_zip). All three store/retrieve paths work with scheduler cleanup jobs.
- Container short-TTL proof (20/20 PASS): no threading.Timer threads before/after 3 stores; result/workbook/zip jobs registered with run_date ~TTL ahead; getters return data before expiry; all three auto-cleaned after TTL, zip file unlinked, jobs removed; lazy expiry in get_result/get_workbook still drops stale entries.
- SIGTERM with a real 30-min result date job pending: throwaway app exited rc -15 in 0.854s; log shows "Background scheduler stopped" + "Application shutdown complete". No 30-minute wait.

## Ruling
Reused the existing `expiry` variable for `run_date` in event_stream/spreadsheet; ticket.py computes `now + timedelta(minutes=_ZIP_TTL_MINUTES)`. Job ids `result-{id}`/`workbook-{id}`/`zip-{id}`; `replace_existing` left at default False since ids are fresh uuids. Kept `threading`/`time` imports (still used for Locks and monotonic). Left the api/events.py:413 "until its timer expires" comment as-is (out of spec scope, harmless).

PR: #86
