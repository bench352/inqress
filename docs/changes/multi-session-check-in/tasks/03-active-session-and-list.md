# 03 — active session and list

Estimate: ~320 changed lines

## Scope

The event page follows the active session.

## Spec

| Area | Change |
|---|---|
| Event header | Place the active session and the attendance mode toggle in one outlined control box, split by a divider (vertical from `sm`, horizontal below). The session trigger takes 40% of the box width from `sm` and shows the `AccessTime` icon, name, date, and a `SyncAlt` icon; the title row keeps Link companion and Settings at the top right (labeled buttons from `sm`, icon buttons below). The trigger opens a picker listing sessions by name and date, the active one highlighted, with no icon or tick. Tapping a session switches the active session immediately with a PUT and closes the picker; closing without a tap does not call the API. |
| Attendance summary | Count guests admitted to the active session, over every guest. |
| Guest list | Attended is the active session, sorted by that check-in time, and the card shows that time. Checked into another session holds every other admit, with no check-in strip on the card; the dialog shows every session's check-in (task 05). A guest with any admit does not appear in Walk-in, Not attended, or the ticket sections. |
| Attendance SSE | Patch the matching session time on the participant. A clear empties only that session. |
| Mode control | Keep the existing mode confirm. The toggle is full width with no separate “Attendance mode” label: Disabled uses `Block` on `error`, Test uses `ScienceOutlined` on `warning` (matching the kiosk indicator), and Live uses `PlayCircleOutlineOutlined` on `success`. A session switch does not change mode. |
| Walk-in approval | The approval dialog writes the active session and does not name it; the operator sees the active session in the page header. |

## Verify

- `cd frontend && npm run format:check && npm run lint && npx tsc -b`
- Switch the active session from the picker → Attended and the count follow the new session, and the picker closes.
- A guest admitted only to the other session → that guest sits in Checked into another session.
- Close the picker without choosing a session → the active session and the list stay on the prior session, with no API call.
