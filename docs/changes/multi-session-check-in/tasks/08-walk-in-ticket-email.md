# 08 — walk-in ticket email

Estimate: ~220 changed lines

## Scope

A walk-in sees the active session and receives a working ticket by email.

## Spec

| Area | Change |
|---|---|
| Approval | Queue the ticket email after the walk-in admit commits. The approval stays successful when email fails. |
| Ticket email | Share one participant send path between the Email ticket action and the walk-in task. Generate the ticket QR image when missing before the email loads it. |
| Delivery | Mark the ticket delivered only after SMTP accepts. Skip when SMTP or the email template is missing. |
| Mode | Send only when the approved event is in Live mode. |
| Walk-in screens | The public form header and code page show the active session name and date. |

## Verify

- `cd backend && uv run ruff format --check src/ && uv run ruff check src/ && uv run mypy src/`
- `cd frontend && npm run format:check && npm run lint && npx tsc -b`
- Approve a walk-in with SMTP set → the guest receives the email and the ticket is marked delivered.
- Approve with SMTP missing → the admit succeeds and the ticket stays not delivered.
- Approve a walk-in whose ticket QR image is missing → the emailed ticket includes the QR.

Acceptance, one per Deliverable:

- Add a session on Event settings and Save → the active session select lists it.
- Scan a guest twice in the active session → the second scan is refused with that session name. Confirm a later active session and scan again → the admit succeeds.
- Confirm a session change → kiosk and scanner show the new name and date.
- A guest admitted only to another session → the count excludes that guest, and the card sits in Checked into another session.
- Open the guest dialog → an empty session shows `-`, and Mark attended on that row records a time.
- Open an event that existed before this change → it has one Admission session, and its prior check-in is attached.
- Two sessions on different dates → events home shows the date range with `2 sessions` on the next line. A one-session event has no count line.
- Open the walk-in form, submit a signup, then reach the kiosk wait screen and approval dialog → the form and wait screen show the active session name and date.
- Submit the walk-in form, enter the code at the kiosk, and approve → the guest receives the ticket email and scans that ticket at the next session.
