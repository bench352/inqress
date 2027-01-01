# 05 — dialog

Estimate: ~340 changed lines

## Scope

The guest dialog lists every session and marks or undoes the active session.

## Spec

| File | Change |
|---|---|
| `frontend/src/pages/eventDetail/components/ParticipantDetailsDialog.tsx` | - Two columns from `sm`. Below that, the options sit under the left column.<br>- Left column: person, attributes, then the session table. One vertical line divides the session name from the time. An empty check-in shows `-`. Format a time as `MMM D, YYYY h:mm A`. A long name ellipsizes, with the full name in `title`.<br>- One Mark checked in or Undo check-in row for the active session, labelled with its name. The row confirms. Confirm at kiosk stays, and is disabled when the active session already has a row.<br>- Remove the single Mark attended / Undo check-in row. Action rows carry no secondary text. |
| `frontend/src/api/participants.ts` | `undoAttendance` takes `sessionId` as a query parameter. `manualCheckin` sends `sessionId` in the body. |

## Verify

- `cd frontend && npm run format:check && npm run lint && npx tsc -b`
- Open a guest with one session filled and another empty → the table shows the time and `-`. The options show one check-in row, named for the active session.
- Mark the active session → that cell shows a time. Undo it → that cell shows `-` and the other session's time remains.
- Open a guest whose active session name is 60 characters at 375px → the name ellipsizes and the dialog does not widen. Hover the name → the full name shows.
