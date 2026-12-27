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

## Verified

- Backend: `uv run ruff format src/` (54 unchanged), `ruff check src/` All checks passed, `mypy src/` Success 54 files.
- Mechanism proof (`/tmp/opencode/t13/verify.py`, in container) 10/10 PASS: 100 rapid PROGRESS frames coalesce to 1; terminal adds exactly one frame, drops pending, clears sticky; a post-interval frame delivers; NOTIFICATION passes immediately and drops the coalesced pending frame; unsubscribe clears pending/last_flush/connections.
- Browser (event a3ca17f7, `/tmp/opencode/t13/browserE.js`) 9/9 PASS: a 400-row import emitted CREATE_PARTICIPANT progress coalesced to 3 frames (~1.71/sec, min gap 501ms) instead of one per row, with the terminal PROGRESS and success NOTIFICATION arriving; GENERATE_TICKET_QR progress coalesced to 42 frames with terminal + success NOTIFICATION; `importResult` returned created=400.

## Ruling

- Coalescing key is `event_type` per event: `job_registry` guarantees one active job per type per event and `SseEvent` carries no separate job id, so `event_type` uniquely identifies the running job's progress.
- The flush is a send-time interval gate (`_FLUSH_INTERVAL_SECONDS = 0.5`) that delivers the latest pending frame, with no background thread, per the AGENTS.md sync convention. Terminal PROGRESS and success/error NOTIFICATION always deliver immediately and drop pending, so the final success frame is guaranteed even when intermediate frames coalesce away.
- Sticky behavior preserved: only a terminal PROGRESS under `UNTIL_TERMINAL` pops sticky (a NOTIFICATION does not), matching tasks 11–12.

PR: #89
