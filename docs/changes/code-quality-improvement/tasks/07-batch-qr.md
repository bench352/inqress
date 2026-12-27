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
