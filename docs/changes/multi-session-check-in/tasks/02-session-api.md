# 02 — session API

Estimate: ~240 changed lines

## Scope

Store many sessions and admit a guest once in each.

## Spec

| Area | Change |
|---|---|
| Sessions API | Save the full session list in one request, in the submitted order. Names may repeat. Refuse an empty name, a missing date, removal of the last session, and removal of a session that has a check-in. |
| Active session API | Set the active session. If the removed session is active, the first session left becomes active. |
| Check-in | Refuse only when the active session already has a row. The refusal is `Already checked in for {session name}.` Undo deletes that session row. Manual check-in and undo accept a session id. Companion manual and assisted check-in use the active session. |
| Walk-in | Approval writes the active session. An event in Disabled mode still refuses. The walk-in form and code responses report the active session name and date. |
| Test mode | A change out of Test still deletes every test check-in for the event, in every session. |
| Participant payload | Add a session list with each check-in time. Keep `checkedInAt` as the active-session time until task 07, including in conflict pickers. |
| SSE | Attendance and cleared events carry the session id. The companion stream carries only active-session attendance. |

## Verify

- `cd backend && uv run ruff format --check src/ && uv run ruff check src/ && uv run mypy src/`
- Save Morning and Afternoon → both persist in that order.
- With the active session set to Afternoon, admit a guest who already has Morning → the admit succeeds.
- Admit that guest again on Afternoon → the refusal names Afternoon.
