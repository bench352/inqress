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

## Verified
- Backend `uv run ruff format --check src/` (64 files), `uv run ruff check src/`, `uv run mypy src/` all pass.
- Captured a 42-case HTTP baseline before the split (emailSettings GET/PUT + 404/401; booth image and walk-in image GET/POST/DELETE incl. bad-type 400, no-file 422; admin walk-in GET/PUT/admit/dismiss/remove; email preview 200/404; ticket message; single email 422/404/500; public walk-in form 200/403) and re-ran it after the container restarted → `diff` empty. Every moved route kept its exact path, method, status, body and headers.
- Bulk email probe (container script against a temp participant, subscribing to the event stream) produced identical SSE frames before and after: `SEND_EMAIL` PROGRESS start, per-participant error notification, terminal PROGRESS, success notification, with the lock released and `is_ticket_delivered` unchanged.
- Live browser smoke: `GET /api/events/70bfb993…/emailSettings` → 200 with `fromHeader: "\"Example Ltd.\" <chriswong@example.com>"`; `GET …/walkIn` → 200 `{enabled:false,link:…,hasWaitingImage:false}`; event GET 200. Container startup logs show the scheduler and poller registered.

## Ruling
- `service/events.py` already exposed the upload get/set/clear helpers and walk-in settings helpers, so it needed no changes; refresh calls stay in the API routers (`service.companion_stream.send_kiosk_refresh`).
- `service/uploads.py` raises dedicated `ImageTooLarge` / `UnsupportedImage` ValueError subclasses from `read_image`; the image router maps them to the original 413 "File is too large" and 400 detail.
- `service/email.py` gained frozen `EmailSetup` / `TicketEmail` dataclasses with `load_email_setup` and `load_ticket_email`; preview/send map the loader's `NotFound` via `api.utils.http_error`, and `bulk_send_task` / `bulk_send_and_notify` take only `(event_id, participant_ids)` and call the services directly.
- Admin walk-in routes live on a second router (`admin_router`, prefix `/events`) in `api/walk_in.py`; the public door-link `router` is unchanged. Single task was enough: non-move lines stayed far below the split threshold.

PR: #112
