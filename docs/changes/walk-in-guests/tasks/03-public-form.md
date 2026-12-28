# 03 — Public form and code page

Needs: 02
Estimate: ~360 changed lines

## Scope

A guest can submit the form and see the 6-digit code.

## Spec

| File | Change |
|---|---|
| `backend/src/service/walk_in.py` | `create_signup(event_id, payload) -> WalkInCodeResponse`. Parses the phone with the existing phone parser and the app default country. Requires a name and an email. The email must have text on both sides of one `@`. A phone is optional. Rejects an unreadable phone. Rejects a duplicate phone or email on that event. Creates a pending participant with `activated` null, a real ticket token, and a random 6-digit `walk_in_code`. Does not return the ticket token. |
| `backend/src/api/walk_in.py` | Public `GET` and `POST /walkIn/{event_id}`. No session cookie. |
| `backend/src/main.py` | Mount that router without `verify_session_cookie`. |
| `backend/src/schema/rest.py` | `WalkInSignupRequest` and `WalkInCodeResponse` with `eventName` and `code`. Caps title at 20, name at 200, phone at 32, and email at 320 characters. |
| `frontend/src/pages/walkIn/WalkInForm.tsx` | Card headed by the event name. Fields are title, name, phone, and email, with the same length caps. Button is "Submit". After submit, the card shows the code in place and keeps it in this tab's session storage, so refresh shows the same code. Closed state when the switch is off or the event is not live, with a Refresh button that repeats the form GET. |
| `frontend/src/pages/walkIn/WalkInCode.tsx` | Event name, then "Please continue your sign-up at the reception. On the kiosk device:", then a numbered list: "Tap I'm a walk-in guest on the kiosk." with the button name in an outlined chip, and "Punch in this code.", then the code. |
| `frontend/src/router.tsx` | Public route `/walk-in/$eventId`. |

## Verify

- Frontend: `npm run lint`, `npx tsc -b`. Backend: `uv run ruff check src/`, `uv run mypy src/`.
- Submit a name and an email. The form page shows six digits and the two steps.
- Refresh in this tab. The same code shows.
- Submit the same email again. The form says "Please ask reception for help."
- Turn the switch off. The form shows its closed state and a Refresh button.

Security: the public response has no ticket token and no companion token.

PR: #71
