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

## Verified
- Backend `uv run ruff format --check src/` (65 files), `uv run ruff check src/`, `uv run mypy src/` all pass.
- Probed 20 phone/email/manual cases before and after the change on event 70bfb993 (not found, missing args, conflict, already checked in, inactive, not admitted, disabled, success, success-then-already; phone/email conflict payloads with `conflictingParticipants`; `T38EMAIL@x.test` trimmed/uppercased) plus kiosk `SCAN_REFUSAL` frames for `scan_ticket` garbage/empty input → `diff` empty. Responses and SSE frames are byte-identical.
- Browser smoke: `POST /api/events/70bfb993…/checkin/phone`, `/checkin/email`, `/checkin/manual` → 200 `{success:false, detail:{reason:"Event check-in is not active", title:null, name:null}}` (11/12/11 disabled-mode passthrough). Event restored to 12 participants, disabled, walkIn disabled.

## Ruling
- The module-level `refuse(reason, title=None, name=None)` accepts optional title/name so scan refusals delegate with their existing participant fields; `scan_ticket`'s local closure was renamed `scan_refuse` to avoid shadowing it.
- `_checkin_participant` opens its own session for the duplicate-attendance check and is called from inside the lookup session, so the participant's title/name remain readable.

PR: #114
