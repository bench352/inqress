# 04 — Kiosk walk-in

Needs: 03
Estimate: ~450 changed lines

## Scope

The kiosk can take the code and show the wait. The guest can cancel.

## Spec

| File | Change |
|---|---|
| `backend/src/service/walk_in.py` | `accept_code(event_id, code)` marks `walk_in_waiting` and returns the guest. `cancel_wait(event_id, participant_id)` clears the flag. An unknown code returns a miss. Five misses pause that path for 30 seconds. |
| `backend/src/api/companion.py` | `POST /events/{event_id}/companion/walkIn/code` and `POST .../walkIn/cancel`, both behind `_companion_dep`. |
| `backend/src/schema/sse.py` | `SseEventType.WALK_IN_WAITING`. `accept_code` emits it on the event stream. |
| `frontend/src/pages/companion/kiosk/CoverScreen.tsx` | A button labelled "I'm a walk-in guest" when the event allows walk-in and is live. |
| `frontend/src/pages/companion/kiosk/WalkInPanel.tsx` | Even columns. Form QR on the left. Pad on the right. The sixth digit submits. The form QR renders once when the kiosk loads and stays mounted. Digit entry does not recreate it. |
| `frontend/src/pages/companion/kiosk/WalkInWait.tsx` | Image on top, full width when it fits. A tall image shrinks. A small image grows. The image is never cropped or stretched. With no image, that area shows `HourglassEmptyIcon` at 200px, centered, and the greeting band does not move. Greeting band reads "Hi {title} {name}, please wait while we confirm your registration." The title is omitted when empty. Cancel returns to the pad. |
| `frontend/src/pages/companion/CompanionKiosk.tsx` | Opens the panel from the cover. Shows the wait from the code response. An attendance event for that guest shows the usual success. |

## Verify

- Frontend: `npm run lint`, `npx tsc -b`. Backend: `uv run ruff check src/`, `uv run mypy src/`.
- Type a known code. That kiosk shows the greeting and the image.
- With no waiting image, the wait screen shows the hourglass above the greeting.
- Type a wrong code. The pad clears and says "Code not recognized."
- Cancel. The kiosk returns to the pad, and the signup remains.

A guest can wait with no Admit until task 05. Cancel leaves the signup in place.
