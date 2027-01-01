# 06 — Kiosk doorbell

Needs: 01, 03, 04
Estimate: ~250 changed lines

Blocked on your looping doorbell sound file, placed at `frontend/src/assets/soundEffects/helpCall.*`.

## Scope

Add the Call for help button and overlay on the kiosk, the companion endpoint with its throttle, and the admin snackbar.

## Spec

| Area | Change |
|---|---|
| `backend/src/api/companion.py` | `POST /api/events/{eventId}/companion/help` under the companion dependency. In-memory 15 s per-event throttle. On pass: doorbell push, title "Help needed: {event}", body "A guest called for help at the kiosk", tag and topic `help-{eventId}`, ttl 300, urgency high, requires interaction. Also publishes `HELP_REQUESTED`. |
| `backend/src/schema/sse.py`, `backend/src/service/event_stream.py` | Add `HELP_REQUESTED`. |
| `frontend/src/pages/companion/kiosk/CompanionKiosk.tsx` | Call for help pill fixed top-right on paired screens. Help state: POST, open overlay, loop the new sound through howler, vibrate once. Close on Cancel or after 60 s. Add the sound to `KIOSK_SOUNDS`. |
| `frontend/src/pages/companion/kiosk/HelpOverlay.tsx` | White card, 2px black border, MUI default radius, no card shadow, background animates between white and `#fff9c4`, static `NotificationsActive` icon. Text "Calling for help" and "Staff have been notified. Please wait a moment." Cancel pill with `KIOSK_SHADOW`. |
| `frontend/src/pages/eventDetail/EventDetail.tsx` | Stream listener: `HELP_REQUESTED` shows the warning snackbar "Kiosk is calling for help". |

## Verify

- From `frontend/` and `backend/`: the repo verify commands.
- Kiosk tap shows the overlay and looping sound, and the admin device gets a push. An open event page shows the snackbar. A second tap under 15 s skips the push. Cancel stops the sound.
- Accepted: fresh Chrome install installs with one tap, works from precache offline, and shows `#003c6c` over admin and black over the scanner. An iPhone home screen install gets push only from the installed app. A sync adding 5 participants sends one digest that opens the event. A source error sends one onset and one recovery push. A kiosk tap reaches the push, the snackbar, and the event page on click.
