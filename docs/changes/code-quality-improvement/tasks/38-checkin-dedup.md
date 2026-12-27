# 38 — checkin-dedup

Estimate: ~90 changed lines

## Scope
Deduplicate `checkin_by_phone` and `checkin_by_email` with shared helper functions; responses unchanged.

## Spec

| File | Change |
|---|---|
| `backend/src/service/checkin.py` | - Module-level `refuse(reason)` building the existing failure `CheckinResponse`; `scan_ticket`'s local `refuse` (:133-142) keeps `_emit_scan_refusal` then delegates.<br>- New `_checkin_participant(event_id, event, participant, method)` covering already-checked-in, inactive, `insert_attendance`, `emit_attendance` and the success response; called by both lookups with `"phone"` / `"email"`.<br>- Replace the inline `CheckinResponse` / `CheckinErrorDetail` blocks (~10 each) across `checkin_by_phone` (:226-343), `checkin_by_email` (:346-461) and `checkin_manual` (:464-499); keep the differing not-found reasons and `CheckinConflictDetail` payloads. |

## Verify
- `uv run ruff format --check src/`
- `uv run ruff check src/`
- `uv run mypy src/`
- Phone and email check-ins: not found, conflict, already checked in, inactive, success → identical JSON, status and SSE frames as before.
- Scan refusal still emits `SCAN_REFUSAL` to kiosks on every refusal.
