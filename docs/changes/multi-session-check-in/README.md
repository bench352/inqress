# Multi-session check-in

## Background

An organizer needs a guest admitted again at a later session. Today one attendance row per guest blocks that second admit.

## Deliverables

- An organizer can add, rename, reorder, and remove sessions. Each session has a name and a date.
- A guest is admitted once per session. A repeat scan in the active session is refused with that session name. A later session admits a guest who missed an earlier session.
- The organizer switches the active session from a picker. Kiosk and scanner then show that session name.
- Attended and the attendance count follow the active session. A guest admitted only to another session sits in Checked into another session.
- The guest dialog lists each session with its check-in time, or a dash. Staff can mark or undo the active session from the options column.
- An existing event keeps its guests and check-ins as one Admission session on its current date.
- Events home shows the date range. When the event has more than one session, that same line adds `(N sessions)`.
- The walk-in code page shows the active session name and date. The form does not.
- A walk-in approved at the kiosk receives the ticket by email. That ticket scans at later sessions.

## Design

### Structure

```mermaid
C4Component
title Component diagram for active-session check-in

Person(organizer, "Organizer", "Sets sessions and the active session")
Person(guest, "Guest", "Presents a ticket")

Container_Boundary(browser, "Browser") {
  Component(eventPage, "Event page", "React", "Session select, guest list, guest dialog")
  Component(settingsPage, "Event settings", "React", "Session list")
  Component(scanner, "Scanner", "React", "Shows the active session")
  Component(kiosk, "Kiosk", "React", "Shows the active session")
}

Container_Boundary(server, "FastAPI") {
  Component(sessionSvc, "Session service", "Python", "Stores sessions and the active session")
  Component(checkinSvc, "Check-in service", "Python", "Admits a guest once per session")
}

ContainerDb(db, "SQLite", "event_session and attendance_log")

Rel(organizer, eventPage, "Switches the active session")
Rel(organizer, settingsPage, "Saves sessions")
Rel(guest, scanner, "Presents a ticket")
Rel(guest, kiosk, "Presents a ticket")
Rel(eventPage, sessionSvc, "Sets the active session", "HTTPS")
Rel(settingsPage, sessionSvc, "Saves the session list", "HTTPS")
Rel(scanner, checkinSvc, "Submits a scan", "HTTPS")
Rel(kiosk, checkinSvc, "Submits a scan", "HTTPS")
Rel(sessionSvc, scanner, "Pushes the active session", "SSE")
Rel(sessionSvc, kiosk, "Pushes the active session", "SSE")
Rel(sessionSvc, db, "Reads and writes sessions")
Rel(checkinSvc, db, "Writes one attendance row per session")
```

> **Legend**
> - Organizer: the admin in the browser
> - Guest: the person with a ticket
> - Event page: React page for the active session, the list, and the dialog
> - Event settings: React page for the session list
> - Scanner: phone companion that scans tickets
> - Kiosk: booth companion that scans tickets
> - Session service: FastAPI service for sessions and the active session
> - Check-in service: FastAPI service that admits a guest once per session
> - SQLite: store for event_session and attendance_log
> - Arrow: one-way call, labelled on the line

### Flow

```mermaid
sequenceDiagram
title Sequence diagram for a scan against the active session
actor Guest
participant Scanner
participant Checkin as Check-in service
participant DB as SQLite
Guest->>Scanner: Presents ticket
Scanner->>Checkin: POST scan
Checkin->>DB: Read active session
Checkin->>DB: Read attendance for that session
alt Row already stored
  Checkin-->>Scanner: Refuse and name the session
else No row for that session
  Checkin->>DB: Insert attendance for the active session
  Checkin-->>Scanner: Admit
end
```

> **Legend**
> - Guest: the person with a ticket
> - Scanner: the phone companion
> - Check-in service: FastAPI admit path
> - SQLite: session and attendance_log
> - Arrow: one request or result, labelled on the line

A scan can fill only the active session. A stored row for that session returns a refusal that names the session.

### Walk-in email

```mermaid
sequenceDiagram
title Sequence diagram for a walk-in ticket email
actor Guest
participant Form as Walk-in form
participant Kiosk
participant Admin as Admin event page
participant WalkIn as Walk-in service
participant Email as Email task
participant SMTP as SMTP server
Guest->>Form: Submit name and email
Form->>WalkIn: POST signup
WalkIn-->>Form: Six-digit code
Guest->>Kiosk: Enter the code
Kiosk->>WalkIn: POST accept code
WalkIn-->>Admin: WALK_IN_WAITING
Admin->>WalkIn: POST admit
WalkIn->>WalkIn: Activate guest, clear walk-in code, and write active-session attendance
WalkIn-->>Admin: 204 No Content
WalkIn->>Email: Queue send task after commit
Email->>Email: Generate ticket QR when missing
Email->>SMTP: Send ticket email
Email->>WalkIn: Mark ticket delivered on success
```

> **Legend**
> - Guest: the person filling in the walk-in form
> - Walk-in form: the public phone page
> - Kiosk: booth companion that accepts the code
> - Admin event page: page where staff approve the guest
> - Walk-in service: FastAPI service for walk-in signup and approval
> - Email task: background task that sends the ticket email
> - SMTP server: the event's configured mail server
> - Arrow: one request or result, labelled on the line

Approval remains successful when email fails. The guest can use the emailed ticket at later sessions.

### Layout

The event page places the session trigger and the attendance mode toggle in one outlined control box, split by a divider. The trigger opens a picker listing sessions by name and date, the active one highlighted; tapping a session switches immediately. The page has no participant-count chip. The check-ins summary, labelled Check-ins, stays visible in Disabled mode.

Events home shows the date range, or one date. The same line adds `(N sessions)` only when the event has more than one session. The list sorts by the first session date.

Event settings replaces the date field with a session list. Save writes every row at once.

The scanner adds a centered strip above the footer with the active session name only. The kiosk puts a grey plate under the event name with the session clock icon and name only. The closed screen and the kiosk wait screen show no session. The walk-in code page shows the active session name and date. The form does not.

Attended lists the active session, and the card shows that time. Checked into another session lists every other admit; the card carries no check-in strip, because the dialog shows every session's check-in.

The wide dialog has two columns. Left is the person, attributes, and a session table with one vertical line and an ellipsized session name. Right is the options, with one mark or undo row for the active session, labelled with its name. Action rows carry no secondary text. A phone places the options under the left column.

### Rules

A session has a name and a date. The clock does not block a scan. Names may repeat, because companions show the name and the date.

Test mode remains an event setting. A change out of Test deletes test check-ins in every session. There is no check-out.

Walk-in approval writes the active session. An event in Disabled mode still refuses that approval.

Walk-in approval clears the walk-in code in the same transaction as activation and the attendance row. The guest is a ticket guest from then on. Guests approved before this change keep their code.

A session switch does not change Disabled, Test, or Live. The mode control is the only way to turn the door off.

Walk-in approval writes the session showing in the header at approve time. A session switch before approve moves that write.

## Tasks

- [x] [01 — session rows](tasks/01-session-rows.md)
- [x] [02 — session API](tasks/02-session-api.md)
- [x] [03 — active session and list](tasks/03-active-session-and-list.md)
- [x] [04 — settings](tasks/04-settings.md)
- [x] [05 — dialog](tasks/05-dialog.md)
- [x] [06 — companions](tasks/06-companions.md)
- [x] [07 — date contract](tasks/07-date-contract.md)
- [x] [08 — walk-in ticket email](tasks/08-walk-in-ticket-email.md)
- [x] [09 — walk-in convert](tasks/09-walk-in-convert.md)

## References

- [docs/memo/multi-session-login-research.md](../../memo/multi-session-login-research.md)
