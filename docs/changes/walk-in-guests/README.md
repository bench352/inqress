# Walk-in guests

## Deliverables

- A guest opens the door link, enters a name and a phone or an email, and receives a 6-digit code with two steps.
- The kiosk Walk-in page is an even split. A correct code fills that kiosk with the waiting image and the greeting.
- The event page lists walk-ins above To be admitted. A waiting guest opens one dialog. Admit checks that guest in, and the kiosk shows the usual success.
- Event settings opens Walk-in guests. The switch, the image, and the door link with a QR live on that page.

## Design

### Flow

```mermaid
sequenceDiagram
  title Sequence: walk-in from signup to admit
  actor Guest as Guest phone
  participant Kiosk as Kiosk (companion cookie)
  participant Admin as Admin page (session cookie)
  participant API as FastAPI
  Guest->>API: POST signup via door link
  API-->>Guest: 6-digit code and two steps
  Guest->>Kiosk: guest types the code on the pad
  Kiosk->>API: POST code (companion)
  API-->>Kiosk: waiting guest
  API--)Admin: SSE WALK_IN_WAITING
  Admin->>API: POST admit
  API--)Kiosk: SSE ATTENDANCE
  API-->>Admin: admitted and checked in
  Kiosk-->>Guest: success screen
```

Key: `-->>` is the HTTP response to the caller. `--)` is an event pushed over a server
stream. The guest phone holds no cookie. The ticket token stays on the server.

### Layout

Mockups for every screen are in [assets/mockups.html](assets/mockups.html).

The kiosk page is half form QR and half pad. The waiting screen keeps the whole image
above a greeting band. With no image, the image area shows an hourglass. The phone form is
one card headed by the event name. The code page lists the two steps, then the code. The
dialog heading is the guest name, with phone, code, Admit, and Dismiss. The list card has
no Admit button.

## Decisions

- Chose the event UUID as the door key over a new token, because it is already random and no extra credential is needed.
- Chose a hidden ticket token over a claim table, because `Participant.ticket_token` is required.
- Chose dialog-only Admit over a card button, because the receptionist works from the dialog.
- Chose no second-kiosk rule over refuse or move, because one kiosk is how the event runs.
- Chose an even kiosk split over a stacked page, because both actions share the booth.
- Chose switch-first settings over a door-first page, because the switch is the gate.
- Chose no signup cap over an in-memory hourly limit, because that limit resets on restart and does not identify the caller.
- Chose the split link block over stacked or QR-first layouts, because the code and the link should be visible together.

## Tasks

- [X] [01 — Schema](tasks/01-schema.md)
- [X] [02 — Settings page](tasks/02-settings-page.md)
- [X] [03 — Public form and code page](tasks/03-public-form.md)
- [ ] [04 — Kiosk walk-in](tasks/04-kiosk-walk-in.md)
- [ ] [05 — Admin list and admit](tasks/05-admin-admit.md)

## References

None. The design comes from the design session and the current code.
