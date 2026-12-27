# 05 — Admin list and admit

Needs: 04
Estimate: ~360 changed lines

## Scope

The receptionist sees the waiting guest and checks them in.

## Spec

| File | Change |
|---|---|
| `backend/src/schema/rest.py` | `ParticipantResponse` gains `walkInCode` and `walkInWaiting`. A null code means the guest is not a walk-in. |
| `backend/src/service/walk_in.py` | `admit(event_id, participant_id)` sets `activated` true, inserts attendance with method `walk-in`, clears `walk_in_waiting`, and emits the attendance event. Refuses a guest who is not waiting. `dismiss` clears the wait and sends `CLEAR_WALK_IN` to kiosk mode. `remove` deletes that walk-in row and clears a wait. `accept_code` treats a code whose participant already has attendance as a miss, so an admitted guest cannot re-enter the wait. |
| `backend/src/api/events.py` | `POST /events/{event_id}/walkIn/{participant_id}/admit`, `POST .../dismiss`, and `DELETE .../walkIn/{participant_id}`. |
| `frontend/src/hooks/useEventStream.tsx` | `WALK_IN_WAITING` invalidates participants and opens the dialog. |
| `frontend/src/pages/eventDetail/EventDetail.tsx` | Section Walk-in guests above To be admitted. Hidden when empty. |
| `frontend/src/pages/eventDetail/components/WalkInSection.tsx` | The card shows name, full phone, and code. A waiting card shows a Waiting mark and no Admit. Other cards say "Not at a kiosk yet." Remove asks first. The name opens details. |
| `frontend/src/pages/eventDetail/components/WalkInAdmitDialog.tsx` | One guest. Heading is the name. Phone, code, Admit, and Dismiss. Close hides the dialog and does not focus Admit. |
| `frontend/src/pages/companion/CompanionKiosk.tsx` | Handles the `CLEAR_WALK_IN` control command. |

## Verify

- Frontend: `npm run lint`, `npx tsc -b`. Backend: `uv run ruff check src/`, `uv run mypy src/`.
- A signup appears above To be admitted with a code and no Admit.
- A correct kiosk code opens the dialog. Admit checks the guest in. The kiosk shows success. The guest leaves the walk-in list and appears under Attended.
- Dismiss returns the kiosk to the pad. The signup stays.
- An admitted guest's code no longer opens the wait screen.
- Remove asks, then the signup and the code are gone.
