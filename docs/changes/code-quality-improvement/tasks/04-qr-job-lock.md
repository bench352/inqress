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
