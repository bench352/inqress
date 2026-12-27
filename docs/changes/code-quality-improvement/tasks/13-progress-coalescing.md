# 13 — progress-coalescing

Needs: 11, 12
Estimate: ~90 changed lines

## Scope
Bus coalesces PROGRESS per type+job, flushes at an interval, and lets terminal events supersede pending progress.

## Spec

| File | Change |
|---|---|
| `backend/src/service/event_stream.py` | `StreamBus` keeps one pending PROGRESS per `(event_type, job)` per event, replacing the previous pending frame, delivered on a fixed flush interval. NOTIFICATION/ATTENDANCE/CONTROL pass through immediately; a terminal success/error for the type drops its pending PROGRESS. No `maxsize` cap; `unsubscribe` and async disconnect cleanup remove the subscriber and its pending state. |

## Verify

- Backend: `uv run ruff format --check src/`, `uv run ruff check src/`, `uv run mypy src/`.
- Large import (`service/participants.py:765-767`) emits a few progress frames per second, not one per row; the final success frame always arrives.
- QR generation (`service/ticket.py:146`) likewise coalesces per-participant progress and delivers the terminal event.
