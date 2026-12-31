# 06 — companions

Estimate: ~200 changed lines

## Scope

Kiosk and scanner show the active session.

## Spec

| File | Change |
|---|---|
| `backend/src/schema/sse.py` | `CHANGE_SESSION` event type and `ActiveSessionData(session_id, name)`. |
| `backend/src/service/event_stream.py` | `StreamBus.subscribe` takes a keyword-only `seed`. It seeds the sticky map by event type before replaying to the new queue, without fanning out to open connections. |
| `backend/src/service/companion_stream.py` | `active_session_event` reads the active session and returns the sticky frame. `publish_active_session` sends it to both companion modes. |
| `backend/src/api/events.py` | `set_active_session` publishes the active session after the PUT succeeds. |
| `backend/src/api/companion.py` | Display adds `sessionId` and `sessionName`. The companion stream loads the active session and passes it as the subscribe seed. |
| `frontend/src/pages/companion/CompanionScanner.tsx` | Display adds the session fields and `CHANGE_SESSION` patches them. A centered, name-only strip sits above the footer with `#1a1a1a` bottom-bordered chrome. |
| `frontend/src/pages/companion/kiosk/useKioskStream.ts` | Display adds the session fields and `CHANGE_SESSION` patches them. `ATTENDANCE` for another session, or before the on-screen session is known, is dropped. |
| `frontend/src/pages/companion/kiosk/CoverScreen.tsx` | Optional `sessionName` renders a `grey.100` plate between the event name and booth message, spanning the text column, with a centered `AccessTime` icon and the name. |
| `frontend/src/pages/companion/CompanionKiosk.tsx` | Passes `display.sessionName` to the idle screen. |
| `frontend/src/pages/customizeKiosk/CustomizeKiosk.tsx` | Loads the sessions query and passes the active session name to the cover preview. |

The closed screen, walk-in wait screen, and walk-in preview stay unchanged and show no session. Neither surface shows the date.

## Verify

- `cd backend && uv run ruff format --check src/ && uv run ruff check src/ && uv run mypy src/`
- `cd frontend && npm run format:check && npm run lint && npx tsc -b`
- Confirm a session change → scanner strip and kiosk idle plate show the new name without a reload, and neither shows a date.
- A one-session event → both devices show Admission.
- Closing the picker without a tap → both devices keep the prior name.
- An admin mark on another session → the kiosk shows no success.
- Open the closed screen and the walk-in wait screen → neither shows a session. The customize-kiosk preview shows the plate. The walk-in preview does not.
