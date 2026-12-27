# 07 — batch-qr

Estimate: ~90 changed lines

## Scope
Batch QR generation: one session, batched loads and updates, throttled progress.

## Spec

| File | Change |
|---|---|
| backend/src/service/ticket.py | `generate_qrs_task`: - Open one session and load participants with a single `select(...).where(id.in_(...), event_id==event_id)` per chunk (~200); batch `update` statements instead of session+SELECT+UPDATE+commit per row.<br>- Keep per-participant error handling (missing participant / missing token / failure) and error notifications.<br>- Throttle `_send_progress` to a few hundred ms and drop per-row `logger.info`; preserve final progress + success notification and generated QR bytes. |

## Verify
- `uv run ruff format --check src/`
- `uv run ruff check src/`
- `uv run mypy src/`
- Generate QRs for 1000 guests → markedly faster, identical `ticket_img` output, progress still advances.

## Verified
- `uv run ruff format src/` (52 unchanged), `ruff check src/` All checks passed, `mypy src/` Success 52 files.
- Container self-check: 20/20 `ticket_img` byte-identical to `qrcode.make(token)` PNG; empty-token participant skipped (`ticket_img` stays NULL); missing UUID → "not found" error path; temp rows cleaned up.
- DB-write benchmark (1000 rows, PNG bytes precomputed to isolate transactions): old per-row session+SELECT+UPDATE+commit = 2.295s; new chunked = 0.195s → **11.8x**.
- Browser (event a3ca17f7): POST /ticketQRs 1000 guests → 202; SSE GENERATE_TICKET_QR progress advanced 0→1000 (210 throttled frames ≈ 1/340ms), final `inProgress:false` 1000/1000 `numErrors:0`, success notification; full run 71.2s (QR rendering is CPU-bound and unchanged).

## Rulings
- One session, **commit per ~200-row chunk** (not a single commit at the end): QR rendering is CPU-bound and runs outside the write lock, so per-chunk commits keep write transactions short and concurrent check-ins are not blocked (preserves the task-03/04 QR-phase concurrency). "One session" is satisfied; SQLAlchemy flushes the chunk's ORM mutations as batched UPDATEs.
- Batched via ORM attribute mutation + flush rather than explicit `update()`; removed the now-unused `update` import.
- Throttled `_send_progress` to 300ms (force first frame); dropped per-row `logger.info`; kept missing/no-token/QR-failure error notifications, final progress, and success notification.

PR: #83
