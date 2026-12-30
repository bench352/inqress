# 06 — companions

Estimate: ~200 changed lines

## Scope

Kiosk and scanner show the active session.

## Spec

| Area | Change |
|---|---|
| Display payload | Add the active session name and date to the companion display. |
| SSE | Send a sticky active session event to both companion modes after a confirmed session change. A reconnect receives the current active session. |
| Scanner | Add a second footer line with the session name and date, under the event name. |
| Kiosk | Place that line under the event name and above the booth message, on the idle screen and on the disabled screen. |
| Walk-in wait | Show the active session name and date on the kiosk wait screen. |
| Other-session attendance | Ignore attendance and cleared events whose session is not the active session, so an admin mark on another session never shows a companion success. |
| Previews | The kiosk customization and walk-in settings previews show the same session line. |

## Verify

- `cd backend && uv run ruff format --check src/ && uv run ruff check src/ && uv run mypy src/`
- `cd frontend && npm run format:check && npm run lint && npx tsc -b`
- Confirm a session change → scanner and kiosk show the new name and date without a reload.
- A one-session event → both devices show Admission and its date.
- Cancel the session confirm → both devices keep the prior line.
