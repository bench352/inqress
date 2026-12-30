# 05 — dialog

Estimate: ~340 changed lines

## Scope

The guest dialog shows every session and can mark or undo each one.

## Spec

| Area | Change |
|---|---|
| Dialog frame | Use two columns from the `sm` breakpoint up. Below that, place the options under the left column. |
| Left column | Show the person, then attributes, then the session table. One vertical line divides the session name from the time. An empty check-in shows `-`. Format a time as `MMM D, YYYY h:mm A`. |
| Options | Keep Confirm at kiosk, and disable it when the active session already has a row. Add one Undo check-in or Mark attended row per session, in session order. Each row still confirms. |
| Old control | Remove the single Mark attended / Undo check-in row. A mark on a session that is not the active session does not change the active session. |

## Verify

- `cd frontend && npm run format:check && npm run lint && npx tsc -b`
- Open a guest with Morning filled and Afternoon empty → the table shows the time and `-`.
- Mark attended on Afternoon → that cell shows a time, and the active session count rises only if Afternoon is the active session.
- Undo Morning → that cell shows `-`, and the Afternoon row remains.
