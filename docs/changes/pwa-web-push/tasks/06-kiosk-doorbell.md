# 06 — Kiosk doorbell

Needs: 01, 03, 04
Estimate: ~450 changed lines

Soundtrack: `frontend/src/assets/soundEffects/CompanionRingForHelp.aac`, played once per ring.

## Scope

Add the Ring for help button, ring screen, and quiet notice on the kiosk; the companion start/end routes and admin dismiss route; the admin dialog; and the scanner card with sound and buzz.

## Spec

| Area | Change |
|---|---|
| `backend/src/schema/rest.py`, `schema/sse.py` | `RingForHelpResponse`, `RingForHelpEndRequest`, `RING_FOR_HELP`, `RING_FOR_HELP_ENDED`, `RingForHelpData`, `RingForHelpEndedData`. A per-ring `token` identifies the ring: the start answer carries it only to the kiosk that started it, `RingForHelpData` carries it to scanners so they ignore a ring they dismissed, and `RingForHelpEndRequest` carries it back. |
| `backend/src/service/ring_for_help.py` | In-memory one-ring-per-event state, 15 s quiet period after an end, and a 45 s missed-end safety job. Start publishes sticky `RING_FOR_HELP` to admins and scanners and schedules a high-urgency push with tag `ring-{eventId}`, topic `ring-{eventId[:16]}`, ttl 300, requiring interaction. The push runs from a scheduler job so the start response never waits on subscription endpoints. End clears sticky, notifies admins and scanners, and sends `DROP_RING` to kiosks only for an admin dismiss. |
| `backend/src/api/companion.py` | `POST /api/events/{eventId}/companion/ringForHelp` returns `started`, `active`, or `quiet`. `POST /api/events/{eventId}/companion/ringForHelp/end` takes `cutSound` and `token`. |
| `backend/src/api/events.py` | `POST /api/events/{eventId}/ringForHelp/dismiss` hangs up everywhere. |
| `frontend/src/pages/companion/kiosk/RingForHelp.tsx` | Yellow `#fff9c4` Ring for help pill fixed top-right on paired screens, 1.25rem text and bell. Full-screen ring card with a full-width grey to `#fff9c4` blinking header band holding a centered static black `NotificationsActive` icon, white body with "Ringing for help", and a Cancel pill. While the start request is in flight the band is static `grey.100`, the body reads "Contacting staff…", and Cancel shows the MUI loading spinner. Once confirmed the band blinks and the body reads "Staff have been notified. Thank you for your patience."; Cancel shows loading while the end request runs. Small notice in the top-left corner, shown for 5 s in two kinds: quiet uses a black 60px `HourglassTopOutlined` icon and "Thank you for your patience. Please try ringing the bell after a moment."; failed uses a black 60px `ErrorOutlined` icon and "Sorry, please try again." |
| `frontend/src/pages/companion/CompanionKiosk.tsx` | Start opens the card immediately, then plays the soundtrack once and keeps the ring screen for 30 seconds once the server answers `started` or `active`. A `quiet` answer closes the card and shows the quiet notice; an error or a 10 s timeout closes it and shows the failed notice. Cancel awaits the end request; on failure the card stays up and Cancel re-enables. Cancel or `DROP_RING` stops the sound immediately; the screen ending naturally leaves the echo. A tap in the 15 s quiet period shows the quiet notice. |
| `frontend/src/pages/eventDetail/components/RingForHelpDialog.tsx` | Event page dialog over the guest list, including a walk-in approval. Centered black `NotificationsActive` icon above the centered title "Ring for help" and centered body "A guest is waiting for staff at the reception.", one large outlined Dismiss button. Dismiss closes immediately and calls the admin route; failure reopens and shows a snackbar. Escape and backdrop do nothing. |
| `frontend/src/pages/companion/CompanionScanner.tsx`, `RingForHelpAlert.tsx` | Scanner card over the camera until a tap, a global end, or a dismiss. Plays the soundtrack once and buzzes `[1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000]` (five one-second pulses). A local tap stops only that phone and keeps that ring dismissed across a reconnect. A natural end closes the card but leaves the echo. |

## Verify

- From `frontend/` and `backend/`: the repo verify commands.
- Kiosk tap shows the ring screen, plays the soundtrack once, and pushes to admin devices. Open event pages show the dialog; scanners show the card, sound, and five buzzes.
- Dismiss stops the kiosk sound, closes the dialog, and stops every scanner. Cancel on the kiosk does the same. A scanner tap stops only that phone.
- A natural 30 s end closes the screens while the soundtrack echo finishes. A tap during the next 15 s shows the quiet notice.
- The 45 s server safety end handles a kiosk that refreshed mid-ring.
