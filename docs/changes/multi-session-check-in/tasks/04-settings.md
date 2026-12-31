# 04 — settings

Estimate: ~260 changed lines

## Scope

The organizer edits sessions on Event settings.

## Spec

| Area | Change |
|---|---|
| Event settings | Replace the date field with the session list. Each row has a name, a date, a reorder handle, and a row menu with Move up, Move down, and Remove. Add appends a row. Save writes the list once. |
| Remove | Disable the menu's Remove on the last session and on a session with a check-in. The disabled menu item says why. The server still refuses those removals. |
| Active session | If Save removes the active session, the first session left becomes active. |
| Create event | Leave the create form unchanged. The submitted date still seeds Admission. |
| Stored date | Keep `event.date` in sync with the session span until task 07. |

## Verify

- `cd frontend && npm run format:check && npm run lint && npx tsc -b`
- Add Afternoon and Save → the active session select lists Afternoon.
- Open the row menu on a session with a check-in → Remove is disabled and states the count.
- Drag a row, or move it from the reorder handle or row menu, and Save → the active session select and the guest dialog use that order.
