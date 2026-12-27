# 05 — Admin list and admit

Needs: 04
Estimate: ~360 changed lines

## Scope

The receptionist sees the waiting guest and checks them in. The DB `walk_in_waiting` flag is the single source of truth: both clients reconcile against it on (re)connect, and SSE is a nudge to refetch, so a refresh or reconnect never desyncs the flow. One guest waits per event at a time.

## Spec

| File | Change |
|---|---|
| `backend/src/schema/rest.py` | `ParticipantResponse` gains `walkInCode` and `walkInWaiting`. A null code means the guest is not a walk-in. |
| `backend/src/service/walk_in.py` | `create_signup` emits a `WALK_IN_SIGNUP` notification after the insert commits, so the admin card appears live. `admit(event_id, participant_id)` sets `activated` true, inserts attendance with method `walk-in`, clears `walk_in_waiting`, and emits the attendance event. Refuses a guest who is not waiting. `dismiss` clears the wait and sends `CLEAR_WALK_IN` to kiosk mode. `remove` deletes that walk-in row and clears a wait; a data-source-managed row is refused with `409`. `accept_code` treats a code whose participant already has attendance as a miss, so an admitted guest cannot re-enter the wait; it also refuses a second guest with `409` while another is already waiting (one active wait per event). `get_waiting_guest(event_id)` returns the current waiting guest (or null) for kiosk reconcile. |
| `backend/src/schema/sse.py` | `SseEventType.WALK_IN_SIGNUP` (payload reuses `WalkInWaitingData`). |
| `backend/src/api/companion.py` | `GET /events/{event_id}/companion/walkIn/waiting` (companion auth) returns `WalkInAcceptResponse` for the kiosk to restore a wait on boot/reconnect. |
| `backend/src/api/events.py` | `POST /events/{event_id}/walkIn/{participant_id}/admit`, `POST .../dismiss`, and `DELETE .../walkIn/{participant_id}`. |
| `frontend/src/hooks/useEventStream.tsx` | `WALK_IN_WAITING` invalidates participants; the reconcile effect in EventDetail opens the dialog. `WALK_IN_SIGNUP` invalidates participants (no dialog). Exposes `openWalkInAdmit(participantId)` so the details dialog can reopen it. |
| `frontend/src/pages/eventDetail/EventDetail.tsx` | Section Walk-in guests above To be admitted. Hidden when empty. `pendingCount`, `notReadyCount`, and `notReadyIds` exclude walk-ins, so an unapproved guest never counts toward "waiting to be admitted" or "Some tickets are not ready" and is never sent to Make all tickets. A reconcile effect opens the approval dialog from the server's `walkInWaiting` flag (recovering after refresh/reconnect); a dismissed-id ref guards against nag-reopening a dialog the receptionist closed. Passes `onReviewWalkIn` to the details dialog. |
| `frontend/src/pages/eventDetail/components/WalkInSection.tsx` | Presentational (`participants`, `onOpen`). The card shows the name and a larger monospace code, with a Waiting chip top-right beside the name only while waiting. No phone, footer, or action buttons. The whole card opens details. |
| `frontend/src/pages/eventDetail/components/WalkInAdmitDialog.tsx` | Title "A walk-in guest is waiting for your approval". Name with a Waiting chip, then email and phone icon rows in the details-dialog style, then the code on a tinted "Walk-in code" band. Two full-width stacked buttons below: green Approve and outlined Cancel on kiosk. No `DialogActions`. Close hides the dialog. |
| `frontend/src/pages/eventDetail/components/ParticipantDetailsDialog.tsx` | For a walk-in: hides Admit and Confirm at kiosk and the ticket action rows, keeps Edit details and Delete. Chip reads Waiting or Walk-in; the ticket row reads "No ticket — walk-in guest". A top Review walk-in approvals button reopens the approval dialog, disabled when the guest is not at a kiosk. Delete routes through the walk-in endpoint so a waiting guest's kiosk screen clears. |
| `frontend/src/pages/companion/CompanionKiosk.tsx` | Handles the `CLEAR_WALK_IN` control command. On every stream connect (boot and reconnect) it fetches `walkIn/waiting` and restores the wait screen if a guest is waiting, or clears a stale wait screen if none is, so a refresh never orphans the flag. |
| `frontend/src/pages/companion/kiosk/WalkInPanel.tsx` | Shows the backend detail for a `409` (`Please ask reception for help.`) as well as `403`/`429`. |

## Verify

- Frontend: `npm run lint`, `npx tsc -b`. Backend: `uv run ruff check src/`, `uv run mypy src/`.
- A signup appears above To be admitted within ~1 s as a card with the name and code, and a Waiting chip only while waiting. It adds nothing to the "waiting to be admitted" or "Some tickets are not ready" counts.
- A correct kiosk code opens the approval dialog immediately. Approve checks the guest in. The kiosk shows success. The guest leaves the walk-in list and appears under Attended.
- Cancel on kiosk returns the kiosk to its main screen (not the code input pad). The signup stays.
- An admitted guest's code no longer opens the wait screen.
- Refreshing the admin page while a guest waits reopens the approval dialog, and Cancel on kiosk still works. Closing the dialog manually does not reopen it until the guest leaves or is reviewed again from details.
- Refreshing the kiosk while a guest waits restores the wait screen; if the admin approved or dismissed during the downtime, the kiosk reconnects idle.
- A second code entered while a guest waits shows "Reception is busy…" on the pad and leaves the first guest untouched.
- The walk-in details dialog shows only Edit details and Delete. Its Review walk-in approvals button reopens the approval dialog after a page refresh while the guest waits, and is disabled when not waiting.
- Delete asks, then the signup and the code are gone; deleting a waiting guest also clears the kiosk screen.
