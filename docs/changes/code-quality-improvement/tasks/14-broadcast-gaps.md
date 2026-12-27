# 14 — broadcast-gaps

Needs: 12, 13
Estimate: ~130 changed lines

## Scope
Fill the 7 participant mutation gaps with admin SSE events so the frontend invalidates `participants`.

## Spec

| File | Change |
|---|---|
| `backend/src/schema/sse.py` | Participant-changed NOTIFICATION event type and data carrying `participant_id` plus changed `ParticipantResponse` fields (`rest.py:127-145`: `is_ticket_ready`, `is_ticket_delivered`, `activated`, `walk_in_waiting`). |
| `backend/src/service/data_source.py` | After `generate_qrs_task` (`:713`), emit participant-changed for `created_ids` so `isTicketReady` lands after QR writes. |
| `backend/src/service/walk_in.py` | - `admit` (`:361`) emits it for `activated`/`walk_in_waiting` after attendance<br>- `cancel_wait` (`:334`) emits it<br>- `dismiss` (`:411`) emits it<br>- `remove` (`:416`) emits it after delete |
| `backend/src/service/participants.py` | `mark_ticket_delivered` (`:419`) emits participant-changed with `is_ticket_delivered`; covers single email (`api/participants.py:249`, `:301`) and delivery mark/unmark (`:327`, `:340`). |
| `frontend/src/hooks/useEventStream.tsx` | Handle the new event type by invalidating `["participants", eventId]`. |

## Verify

- Backend: `uv run ruff format --check src/`, `uv run ruff check src/`, `uv run mypy src/`. Frontend: `npm run format:check`, `npm run lint`, `npx tsc -b`.
- Admitting, cancelling, dismissing, or removing a walk-in updates another open tab without the poll.
- Data-source QR generation, single email, and delivery mark/unmark update `isTicketReady`/`isTicketDelivered` in another tab.
