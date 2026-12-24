# 03 — Public form and code page

Needs: 02
Estimate: ~360 changed lines

## Scope

A guest can submit the form and see the 6-digit code.

## Spec

| File | Change |
|---|---|
| `backend/src/service/walk_in.py` | `create_signup(event_id, payload) -> WalkInCodeResponse`. Parses the phone with the existing phone parser and the app default country. Requires a name and a phone or an email. Rejects an unreadable phone. Rejects a duplicate phone or email on that event. Creates a pending participant with `activated` null, a real ticket token, and a random 6-digit `walk_in_code`. Does not return the ticket token. Caps at 30 creates an hour per event in memory. |
| `backend/src/api/walk_in.py` | Public `GET` and `POST /walkIn/{event_id}`. No session cookie. |
| `backend/src/main.py` | Mount that router without `verify_session_cookie`. |
| `backend/src/schema/rest.py` | `WalkInSignupRequest` and `WalkInCodeResponse` with `eventName` and `code`. |
| `frontend/src/pages/walkIn/WalkInForm.tsx` | Card headed by the event name. Fields are title, name, phone, and email. Helper is "A phone or an email is enough." Button is "Get a code." Closed state when the switch is off or the event is not live. |
| `frontend/src/pages/walkIn/WalkInCode.tsx` | Event name, then "Tap Walk-in on the kiosk.", then "Punch in this code.", then the code. Refresh shows the same code. |
| `frontend/src/router.tsx` | Public routes `/walk-in/$eventId` and `/walk-in/$eventId/code`. |

## Verify

- Frontend: `npm run lint`, `npx tsc -b`. Backend: `uv run ruff check src/`, `uv run mypy src/`.
- Submit a name and an email. The code page shows six digits and the two steps.
- Submit the same email again. The form says to see reception.
- Turn the switch off. The form shows its closed state.

Security: the public response has no ticket token and no companion token.

PR: #71
