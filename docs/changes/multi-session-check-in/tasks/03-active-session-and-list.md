# 03 — active session and list

Estimate: ~320 changed lines

## Scope

The event page follows the active session.

## Spec

| Area | Change |
|---|---|
| Event header | Place a session select beside attendance mode. Confirm in the client with `Switch the active session to {name} · {date}?`, then PUT. Cancel does not call the API. |
| Attendance summary | Count guests admitted to the active session, over every guest. |
| Guest list | Attended is the active session, sorted by that check-in time, and the card shows that time. Checked into another session holds every other admit, and the card shows that session and time. A guest with any admit does not appear in Walk-in, Not attended, or the ticket sections. |
| Attendance SSE | Patch the matching session time on the participant. A clear empties only that session. |
| Mode control | Keep the existing mode confirm. A session confirm does not change mode. |
| Walk-in approval | The approval dialog names the active session it writes. |

## Verify

- `cd frontend && npm run format:check && npm run lint && npx tsc -b`
- Confirm a session change → Attended and the count follow the new session.
- A guest admitted only to the other session → that guest sits in Checked into another session.
- Cancel the confirm → the active session and the list stay on the prior session.
