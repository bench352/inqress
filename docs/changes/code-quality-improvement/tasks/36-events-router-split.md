# 36 — events-router-split

Estimate: ~220 changed lines

## Scope
Split events sub-resources into dedicated routers (URL paths byte-identical) and extract inline logic into services. Split into two tasks if non-move lines exceed 400.

## Spec

| File | Change |
|---|---|
| `backend/src/api/email_settings.py` | New router: GET/PUT `/events/{event_id}/emailSettings` (moved from `api/events.py:129-160`). |
| `backend/src/api/event_images.py` | New router: boothImage and walkIn/image GET/POST/DELETE (moved from `api/events.py:160-235,260-318`); use public `send_kiosk_refresh`. |
| `backend/src/service/settings.py` | `get_email_settings` (:10) returns the enriched response (`resolve_sender_name` + `resolve_from` from `api/events.py:136-145`). |
| `backend/src/service/uploads.py` | Add shared image read+sniff helper raising `ValueError` on size/type, replacing the duplicated validation at `api/events.py:186-200,286-300`. |
| `backend/src/service/events.py` | Upload helpers (:143-232) used by the image router; refresh stays in the API. |
| `backend/src/api/walk_in.py` | Add admin router for `/events/{event_id}/walkIn` GET/PUT and admit/dismiss/remove POST/DELETE (moved from `api/events.py:238-257,321-351`), calling `service.walk_in` (:361, :411, :416). |
| `backend/src/api/events.py` | Keep event, template, mode, accentColor, ticketImages routes; register the extracted routers in `main.py` on the authenticated router. |
| `backend/src/api/participants.py` | - Extract email preview/send shared setup (settings, sender name, subject, template, ticket image) into `service/email.py`, deduped with `bulk_send_task` (:177-209).<br>- Call `bulk_send_and_notify(event_id, ids)` without the five injected functions (:375-384). |
| `backend/src/service/email.py` | `bulk_send_task`/`bulk_send_and_notify` call `service.events`, `service.participants`, `service.checkin` directly; keep behavior and SSE frames identical. |

## Verify
- `uv run ruff format --check src/`
- `uv run ruff check src/`
- `uv run mypy src/`
- Every moved endpoint keeps its exact path, method and status → frontend calls unaffected.
- Pre-send preview and bulk email → identical HTML/subject/errors and delivered flags.
