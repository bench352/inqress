# 34 — refresh-helper

Estimate: ~45 changed lines

## Scope
One public kiosk-control helper in `service.companion_stream`; replace every inline REFRESH/CLOSE rebuild.

## Spec

| File | Change |
|---|---|
| `backend/src/service/companion_stream.py` | Add module-level `send_kiosk_refresh(event_id)` and `send_kiosk_command(event_id, command, params=None)` sending `ControlCommandData` to `modes={"kiosk"}`. |
| `backend/src/api/events.py` | - Delete `_notify_kiosk_refresh` (:22-31); call `send_kiosk_refresh` at :256, :305, :317.<br>- Replace inline REFRESH sends at :64-72, :206-216, :226-234, :375-383 with `send_kiosk_refresh`.<br>- Drop redundant inline `service.companion_stream as _cs` imports at :206, :373. |
| `backend/src/api/admin.py` | - Replace inline REFRESH sends at :53-61 and :68-76 with `send_kiosk_refresh`.<br>- `close_kiosks` (:80-91) uses `send_kiosk_command(event_id, "CLOSE")`. |

## Verify
- `uv run ruff format --check src/`
- `uv run ruff check src/`
- `uv run mypy src/`
- Change event name, accent color, kiosk message, booth image, waiting image, walk-in settings → a connected kiosk receives one REFRESH each.
- Call the refresh endpoint and close-kiosks → same frames and `sent` count as before.

## Verified
- Backend `uv run ruff format --check src/` (56 files), `uv run ruff check src/`, `uv run mypy src/` all pass.
- Live kiosk SSE stream (`GET /api/events/70bfb993…/companion/streams?mode=kiosk`) + admin cookie: PUT event name, PUT accent color, PUT kiosk message, POST + DELETE booth image, POST + DELETE waiting image, PUT walk-in settings on + off, and POST `/api/admin/events/…/companion/refresh` each delivered exactly one `CONTROL` / `COMMAND` frame `{"command":"REFRESH","params":{}}`.
- POST `/api/admin/events/…/companion/close-kiosks` returned `{"ok":true,"sent":1}` and delivered one `CLOSE` frame; the refresh endpoint returned `{"ok":true}`.

PR: #110
