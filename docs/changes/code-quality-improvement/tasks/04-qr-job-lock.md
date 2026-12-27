# 04 — qr-job-lock

Estimate: ~15 changed lines

## Scope
Take the `ticket_qr` job lock around internal QR generation triggered by imports/syncs.

## Spec

| File | Change |
|---|---|
| backend/src/service/participants.py | `bulk_create_and_notify` (~:800-804): before calling `service.ticket.generate_qrs_task`, acquire `mark_job_active(event_id, "ticket_qr")`; skip or release cleanly if already active; `mark_job_done(event_id, "ticket_qr")` in `finally` (pattern: `api/participants.py:398-406`). |
| backend/src/service/data_source.py | `sync_source` (~:713): wrap `service.ticket.generate_qrs_task(..., notify=False)` with the same `mark_job_active`/`mark_job_done(event_id, "ticket_qr")` pair; skip if lock held. |

## Verify
- `uv run ruff format --check src/`
- `uv run ruff check src/`
- `uv run mypy src/`
- Start admin QR generation, then trigger import/sync with new participants → admin endpoint returns 409 and the two jobs never overlap; lock is released in all paths.

## Verified
- `uv run ruff format src/` (51 unchanged), `ruff check src/` All checks passed, `mypy src/` Success 51 files.
- Browser (authenticated admin page, event a3ca17f7): imported 300 new participants via `POST /participants` (202). Watched `/streams` SSE; on a live `GENERATE_TICKET_QR PROGRESS inProgress:true (2/300)` frame (internal import QR job holds the lock), `POST /ticketQRs` returned **409** `{"detail":"Ticket QR generation is already in progress for this event"}`. After the 300-QR job finished, `POST /ticketQRs` returned **202** (lock released). Mutual exclusion + clean release confirmed.

Ruling: the internal import/sync paths run as background tasks (no HTTP), so "already active" skips QR generation (`result.created and mark_job_active(...)`) rather than raising; the admin API keeps its existing 409. The reverse direction (internal skips while an admin QR job holds the lock) uses the same atomic `mark_job_active` gate. `finally` releases the lock on every path, including exceptions.

PR: #80
