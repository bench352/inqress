# 02 — Settings page

Needs: 01
Estimate: ~280 changed lines

## Scope

An admin can turn walk-in on, store the waiting image, and copy the door link.

## Spec

| File | Change |
|---|---|
| `backend/src/schema/rest.py` | `WalkInSettingsResponse` with `enabled`, `link`, and `hasWaitingImage`. |
| `backend/src/service/events.py` | `get_walk_in_settings`, `set_walk_in_enabled`, `set_waiting_image`, `get_waiting_image`, `clear_waiting_image`. Image checks reuse `service.uploads.sniff_image_type` and `max_upload_bytes`. |
| `backend/src/api/events.py` | `GET` and `PUT /events/{event_id}/walkIn`. `GET`, `POST`, and `DELETE /events/{event_id}/walkIn/image`, following the booth image routes. |
| `frontend/src/pages/walkInSettings/WalkInSettings.tsx` | Page order is switch, image with a 16:9 preview, then the link, Copy, and a door QR. The helper says the form stays closed until the switch is on and the event is live. |
| `frontend/src/router.tsx` | Route `/admin/events/$eventId/walkIn`, beside `customizeKioskRoute`. |
| `frontend/src/pages/eventDetail/EventSettings.tsx` | A row under Additional settings, beside Kiosk customization. |

## Verify

- Frontend: `npm run lint`, `npx tsc -b`. Backend: `uv run ruff check src/`, `uv run mypy src/`.
- Open the page. Turn the switch on and save. Reload and the switch is still on.
- Upload an image. The preview shows it. Copy returns the door link.
