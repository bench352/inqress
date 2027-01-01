# 07 — date contract

Estimate: ~200 changed lines

## Scope

Dates come from sessions. The stored event date goes away.

## Spec

| Area | Change |
|---|---|
| Ticket | Render `eventDate` as the session date range, or the one date when sessions share a day. |
| Events home | Show the same range as `Apr 12 – May 3, 2026`, or `Apr 12, 2026` for one date. The same line adds `(N sessions)` only when the event has more than one session. Sort events by the first session date. The event page has no date chip; its session trigger shows the active session date. |
| Schema | Drop `event.date`. Create still accepts a date and stores it only on the Admission session. Event responses include the session list. |
| Participant payload | Readers use the session list. Keep `checkedInAt` only on conflict participants as the active-session time. |

## Verify

- `cd backend && uv run ruff format --check src/ && uv run ruff check src/ && uv run mypy src/`
- `cd frontend && npm run format:check && npm run lint && npx tsc -b`
- Create an event with a date → one Admission session on that date, and the event page shows that date on the session trigger.
- Two sessions spanning days → the ticket and events home show the range, and events home adds `(2 sessions)` on the date line.
- A one-session event → the ticket and events home show one date, and events home has no session count.
